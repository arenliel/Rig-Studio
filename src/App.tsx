import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FileUp,
  FlipHorizontal2,
  ImagePlus,
  Layers,
  Link2,
  Maximize2,
  Menu,
  Minimize2,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExpressionControls } from './components/ExpressionControls';
import {
  AddArmCombinationModal,
  type AddArmCombinationContext,
} from './components/AddArmCombinationModal';
import { LayerPickerModal } from './components/LayerPickerModal';
import { PoseInspector } from './components/PoseInspector';
import { ProjectImportModal } from './components/ProjectImportModal';
import { StudioAiAssistant } from './components/StudioAiAssistant';
import { ZStackOutliner } from './components/ZStackOutliner';
import type {
  ExternalSceneLoadSignal,
  SceneGestureCommitSignal,
  SceneGestureEditRequest,
} from './components/SceneDirectorView';

const AnimationSimView = lazy(() =>
  import('./components/AnimationSimView').then((m) => ({ default: m.AnimationSimView }))
);
const ExpressionMatrixView = lazy(() =>
  import('./components/ExpressionMatrixView').then((m) => ({ default: m.ExpressionMatrixView }))
);
const MouthActionView = lazy(() =>
  import('./components/MouthActionView').then((m) => ({ default: m.MouthActionView }))
);
const PoseExportView = lazy(() =>
  import('./components/PoseExportView').then((m) => ({ default: m.PoseExportView }))
);
const PsdImporterView = lazy(() =>
  import('./components/PsdImporterView').then((m) => ({ default: m.PsdImporterView }))
);
const SceneDirectorView = lazy(() =>
  import('./components/SceneDirectorView').then((m) => ({ default: m.SceneDirectorView }))
);
import {
  bodyPoseToExpressionPatch,
  extractForearmRuleKey,
  filterArmPosesForView,
  formatArmPoseLabelClean,
  getArmPerspectiveRole,
  getArmPoseRuleKey,
  getAvailableAnglesFromCapabilities,
  resolveArmPoseForIntent,
  resolveArmPoseId,
  resolveBodyPosesForRig,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveForearmLinkRule,
  resolveRestMouthForBundle,
} from './rig/armResolver';
import {
  deleteCustomCharacter,
  getActiveCharacterId,
  loadCharacterIndex,
  loadCustomCharacter,
  saveCustomCharacter,
  setActiveCharacterId,
  updateCustomCharacterProfileOnly,
} from './rig/characterStorage';
import {
  BODY_SLOT_META,
  createNeutralPoseProfile,
  DEFAULT_EXPRESSION,
  getBodyPitchKeys,
  getBodyPoseKeys,
  getHeadAxisKeys,
  getProfileMapKey,
  getSlotMeta,
  HEAD_ANGLE_LABELS,
  HEAD_SLOT_META,
  k,
  neutralBodyMap,
  neutralHeadMap,
  resolveEffectiveBodyPitch,
  RIG_CONSTANTS,
} from './rig/defaultProfiles';
import {
  evaluateBodySlot,
  evaluateBodySlotAxes,
  evaluateCustomBodySlot,
  evaluateCustomBodySlotAxes,
  evaluateCustomHeadSlot,
  evaluateHeadSlot,
  NEUTRAL_TRANSFORM,
} from './rig/interpolation';
import { parseLayerNomenclature } from './rig/nomenclature';
import {
  getHierarchyDepth,
  getParentShortLabel,
  hasCustomParentOverride,
  hasViewParentOverride,
  resolveEffectiveParentMap,
} from './rig/parentHierarchy';
import { rebuildBundleWithDefinition, type PsdImportResult } from './rig/psdImporter';
import {
  applyParsedProjectArchive,
  exportProjectToZipBlob,
  parseProjectArchiveInput,
  type LiveSceneMediaSnapshot,
  type ParsedProjectArchive,
  type ProjectImportConflictMode,
} from './rig/projectArchive';
import {
  cssDeltaToRigDelta,
  findSlotAtCssPoint,
  getCameraViewsForBundle,
  getEffectiveHeadZOrder,
  mapCssPointToForearmElbowNorm,
  paintRigStage,
  type RenderResult,
} from './rig/renderer';
import { buildRigBundleFromRaw } from './rig/rigLoader';
import {
  isDefaultTurnCalibrationProfile,
  sanitizeTurnCalibrationProfile,
  suggestBodyYawNeckAdjust,
  suggestFullBodyPitchPose,
  suggestFullBodyPose,
  suggestFullHeadPoseWithValidation,
} from './rig/rigSuggestions';
import {
  captureExpressionAsGesture,
  DEFAULT_GESTURES,
  GESTURE_CATEGORIES,
  GESTURE_DYNAMIC_LABELS,
  gestureToExpressionPatch,
  loadGestureLibrary,
  loadStoredSceneProject,
  saveGestureLibrary,
  saveStoredSceneProject,
  SCENE_STORAGE_KEY,
  type GestureAction,
  type GestureCategory,
  type GestureEntryDynamic,
} from './rig/sceneDirector';
import {
  detectFrontBackPairs,
  findFrontBackPairForSelection,
  formatTripletTooltip,
  getNodeTripletInfo,
  inferOutlinerSlotFilterHint,
  resolveOutlinerSlotMapping,
  type FrontBackPairInfo,
} from './rig/slotMapping';
import {
  applyAutoRigWithProtection,
  applyLinkedArmTransform,
  applyRelativeTransformDelta,
  expandMirrorSlots,
  getOutlinerQuickGroupSlots,
  getRiggedAxesForView,
  mapAxisPreservingOrientation,
  mirrorKeymapToOpposite,
  resetSlotsInKeymap,
  type OutlinerQuickGroup,
  type RelativeMultiDelta,
} from './rig/studioEditHelpers';
import {
  applyGroupDeltaToProfile,
  buildUnifiedAxisPreviewPatch,
  evaluateTurntableTickPatch,
  mapStudioAxisFromPoseAxis,
  mirrorStudioGroupInProfile,
  resetStudioGroupInProfile,
  resolveContextualTurntablePlan,
  resolveLiveTurntableExtreme,
  updateBodyPitchForearmOverlapInProfile,
  updateBodyYawNeckAdjustInProfile,
  type GroupAxisDeltaInput,
  type StudioGroupDescriptor,
  type TurntableProbeMode,
} from './rig/studioGroups';
import {
  isSlotHiddenInPreview,
  makeCustomEntryId,
  reorderZStackVisual,
  resolveGlobalZStackOrder,
  type ZStackEntryInfo,
} from './rig/zStack';
import {
  loadAnimatedGestureLibrary,
  saveAnimatedGestureLibrary,
} from './rig/animatedGestures';
import type {
  AnimatedGesturePreset,
  ArmElbowOrder,
  ArmPoseCode,
  ArmRigConfig,
  BodyPosePreset,
  BodySlotId,
  BridgePoseConfig,
  CameraViewId,
  CervicalBodyPitchAdjust,
  CervicalBodyYawAdjust,
  CharacterLibraryEntry,
  CustomArmCombination,
  CustomSlotParent,
  ExpressionState,
  HeadAngle,
  HeadSlotId,
  HierarchyCompensationMode,
  KeyExtreme,
  LayerKeyTransform,
  MouthChartId,
  PoseAxis,
  RigAssetBundle,
  RigDefinition,
  RigPoseProfile,
  RigSlotId,
  SlotParentRule,
  StudioAxis,
  StudioInspectorMode,
  StudioPreviewScope,
  TurnCalibrationProfile,
  VariantNoteCategory,
} from './types/rig';

interface SceneGestureSession {
  gesture: GestureAction;
  sceneName: string;
  targetBeatId?: string;
  isNew: boolean;
  isMasterOverride: boolean;
}

type TopSection = 'studio' | 'matrix' | 'mouth' | 'sims' | 'scene' | 'psd' | 'export';
type InspectorTab = 'poses' | 'expressions' | 'bodyPhysics' | 'ai';

const CORE_FACE_SUB_SLOTS: HeadSlotId[] = [
  'faceGroup',
  'nose',
  'farEye',
  'nearEye',
  'farBrow',
  'nearBrow',
];

const SKIN_FEATURE_SUB_SLOTS: HeadSlotId[] = ['mole', 'faceHair'];

const BODY_OUTLINER_SLOTS: BodySlotId[] = [
  'torso',
  'torsoShadow',
  'armRight',
  'armLeft',
  'legs',
];

const SECONDARY_OUTLINER_SLOTS: Array<HeadSlotId | BodySlotId> = [
  'sideHairRight',
  'sideHairLeft',
  'neckShadow',
  'cloak',
  'blush',
  'foreheadShadow',
  'sweatDrop',
  'angerVein',
];

const SEPARATED_SHADOW_MAP: Partial<
  Record<RigSlotId, Array<{ slot: HeadSlotId | BodySlotId; label: string }>>
> = {
  headBase: [{ slot: 'foreheadShadow', label: 'Sombra de Frente' }],
  neck: [{ slot: 'neckShadow', label: 'Sombra del Cuello' }],
  torso: [{ slot: 'torsoShadow', label: 'Sombra del Torso' }],
};

function isTransformEdited(t?: LayerKeyTransform): boolean {
  if (!t) return false;
  return (
    Math.abs(t.dx) > 0.2 ||
    Math.abs(t.dy) > 0.2 ||
    Math.abs(t.scaleX - 1) > 0.004 ||
    Math.abs(t.scaleY - 1) > 0.004 ||
    Math.abs(t.rotation) > 0.2
  );
}

function hasSlotStudioEdits(
  slot: RigSlotId,
  ang: HeadAngle,
  profile: RigPoseProfile,
  isBody: boolean,
  isCustom: boolean
): boolean {
  if ((profile.zOverrides?.[ang]?.[slot] ?? 0) !== 0) return true;
  if (isBody) {
    const bodyKeys = getBodyPoseKeys(profile, ang);
    if (isCustom) {
      return (['minus1', 'zero', 'plus1'] as const).some((ext) =>
        isTransformEdited(bodyKeys.custom?.[ext]?.[slot])
      );
    }
    const bSlot = slot as BodySlotId;
    return (['minus1', 'zero', 'plus1'] as const).some((ext) =>
      isTransformEdited(bodyKeys[ext]?.[bSlot])
    );
  }
  const yawMap = profile[getProfileMapKey(ang, 'yaw')];
  const pitchMap = profile[getProfileMapKey(ang, 'pitch')];
  for (const m of [yawMap, pitchMap]) {
    if (!m) continue;
    for (const ext of ['minus1', 'zero', 'plus1'] as const) {
      const tr = isCustom ? m.custom?.[ext]?.[slot] : m[ext]?.[slot as HeadSlotId];
      if (isTransformEdited(tr)) return true;
    }
  }
  return false;
}

function clampExpressionForBundle(prev: ExpressionState, nextBundle: RigAssetBundle): ExpressionState {
  const caps = nextBundle.capabilities;
  const availableAngles = getAvailableAnglesFromCapabilities(caps);
  const nextAng: HeadAngle = availableAngles.includes(prev.ang) ? prev.ang : availableAngles[0];

  const nextEyeR = resolveEyeForBundle(caps, prev.eyeR);
  const nextEyeL = resolveEyeForBundle(caps, prev.eyeL);

  const nextBrowR = resolveBrowForBundle(caps, prev.browR);
  const nextBrowL = resolveBrowForBundle(caps, prev.browL);

  const nextRest = resolveRestMouthForBundle(caps, prev.rest);

  let nextMouthMode = prev.mouthMode;
  if (nextMouthMode === 'rest') {
    if (caps.restingMouths.length === 0 && caps.mouthCharts.length > 0) {
      nextMouthMode = caps.mouthCharts[0];
    }
  } else if (!caps.mouthCharts.includes(nextMouthMode)) {
    nextMouthMode =
      caps.restingMouths.length > 0 ? 'rest' : caps.mouthCharts[0] || 'rest';
  }

  const nextLetter =
    caps.mouthLetters.length === 0 || caps.mouthLetters.includes(prev.letter)
      ? prev.letter
      : caps.mouthLetters[0];

  const armROk = caps.armPosesRight.some((a) => a.id === prev.armR);
  const armLOk = caps.armPosesLeft.some((a) => a.id === prev.armL);

  return {
    ...prev,
    ang: nextAng,
    eyeR: nextEyeR,
    eyeL: nextEyeL,
    browR: nextBrowR,
    browL: nextBrowL,
    rest: nextRest,
    mouthMode: nextMouthMode,
    letter: nextLetter,
    armR: armROk ? prev.armR : resolveArmPoseForIntent(caps, 'Right', 'rest', undefined, nextAng),
    armL: armLOk ? prev.armL : resolveArmPoseForIntent(caps, 'Left', 'rest', undefined, nextAng),
  };
}

function applyNeutralPoseForView(
  prev: ExpressionState,
  targetBundle: RigAssetBundle,
  targetAng?: HeadAngle
): ExpressionState {
  const clamped = clampExpressionForBundle(
    targetAng ? { ...prev, ang: targetAng } : prev,
    targetBundle
  );
  const poses = resolveBodyPosesForRig(targetBundle.rigDefinition, targetBundle.capabilities);
  const neutralPose = poses.find((p) => p.id === 'pose_idle_neutral') || poses[0];
  if (!neutralPose) return clamped;
  const patch = bodyPoseToExpressionPatch(
    neutralPose,
    targetBundle.capabilities,
    targetBundle.rigDefinition,
    clamped.ang
  );
  return {
    ...clamped,
    ...patch,
    ang: clamped.ang,
  };
}

function clampSelectedSlotForBundle(prevSlot: RigSlotId, nextBundle: RigAssetBundle): RigSlotId {
  const caps = nextBundle.capabilities;
  if (
    caps.availableHeadSlots.includes(prevSlot as HeadSlotId) ||
    caps.availableBodySlots.includes(prevSlot as BodySlotId) ||
    caps.customSlots.some((c) => c.id === prevSlot)
  ) {
    return prevSlot;
  }
  return (
    caps.availableHeadSlots[0] ||
    caps.availableBodySlots[0] ||
    caps.customSlots[0]?.id ||
    'headBase'
  );
}

export default function App() {
  const [section, setSection] = useState<TopSection>('psd');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('poses');

  const [bundle, setBundle] = useState<RigAssetBundle | null>(null);
  const [bootingSaved, setBootingSaved] = useState(true);
  const [characterList, setCharacterList] = useState<CharacterLibraryEntry[]>(loadCharacterIndex);
  const [activeCharacterId, setActiveCharIdState] = useState<string>(getActiveCharacterId);
  const [charDropdownOpen, setCharDropdownOpen] = useState(false);
  const charMenuRef = useRef<HTMLDivElement | null>(null);
  const projectImportInputRef = useRef<HTMLInputElement | null>(null);
  const sceneSnapshotGetterRef = useRef<(() => LiveSceneMediaSnapshot) | null>(null);

  const [projectExportBusy, setProjectExportBusy] = useState(false);
  const [projectImportBusy, setProjectImportBusy] = useState(false);
  const [projectNotice, setProjectNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [pendingProjectImport, setPendingProjectImport] = useState<{
    fileName: string;
    parsed: ParsedProjectArchive | null;
    parseError: string | null;
  } | null>(null);
  const [externalSceneLoad, setExternalSceneLoad] = useState<ExternalSceneLoadSignal | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastPsdImport, setLastPsdImport] = useState<PsdImportResult | null>(null);

  const [profile, setProfile] = useState<RigPoseProfile>(() =>
    createNeutralPoseProfile('Nuevo Personaje')
  );
  const [expressionLibrary, setExpressionLibrary] = useState<GestureAction[]>(loadGestureLibrary);
  const [animatedGestures, setAnimatedGestures] = useState<AnimatedGesturePreset[]>(
    loadAnimatedGestureLibrary
  );
  const [historyPast, setHistoryPast] = useState<RigPoseProfile[]>([]);
  const [historyFuture, setHistoryFuture] = useState<RigPoseProfile[]>([]);
  const lastCoalesceRef = useRef<{ key: string; ts: number }>({ key: '', ts: 0 });
  const [expr, setExpr] = useState<ExpressionState>(DEFAULT_EXPRESSION);

  // Keyframe editing state
  const [editAxis, setEditAxis] = useState<PoseAxis>('yaw');
  const [editExtreme, setEditExtreme] = useState<KeyExtreme>('plus1');
  const [previewScope, setPreviewScope] = useState<StudioPreviewScope>('both');
  const [inspectorMode, setInspectorMode] = useState<StudioInspectorMode>('groups');
  const studioAxis = mapStudioAxisFromPoseAxis(editAxis);
  const showOutlinerSelection = inspectorMode === 'piece';
  const [selectedSlot, setSelectedSlot] = useState<RigSlotId>('frontHair');
  const [selectedSlots, setSelectedSlots] = useState<RigSlotId[]>(['frontHair']);
  const [autoRigNotice, setAutoRigNotice] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<{
    head?: boolean;
    face?: boolean;
    features?: boolean;
    neck?: boolean;
    body?: boolean;
    secondary?: boolean;
    custom?: boolean;
  }>({ secondary: true });
  const [expandedShadows, setExpandedShadows] = useState<Record<string, boolean>>({});
  const [expandedFrontBackPairs, setExpandedFrontBackPairs] = useState<Record<string, boolean>>({});
  const [expandedArms, setExpandedArms] = useState<Record<string, boolean>>({});
  const [expandedUpperAngles, setExpandedUpperAngles] = useState<Record<string, boolean>>({});
  const [outlinerMode, setOutlinerMode] = useState<'groups' | 'zstack'>('groups');
  const [hiddenSlots, setHiddenSlots] = useState<Set<string>>(() => new Set());
  const [armEditTarget, setArmEditTarget] = useState<'upper' | 'forearm'>('upper');
  const [pickingElbowPivot, setPickingElbowPivot] = useState(false);
  const [layerPickerOpen, setLayerPickerOpen] = useState(false);
  const [addArmComboContext, setAddArmComboContext] =
    useState<AddArmCombinationContext | null>(null);

  // Stage visual aids
  const [onionSkinZero, setOnionSkinZero] = useState(true);
  const [showGizmo, setShowGizmo] = useState(true);
  const [hideHair, setHideHair] = useState(false);
  const [autoBlink, setAutoBlink] = useState(false);
  const [blinkClosed, setBlinkClosed] = useState(false);
  const [turntablePlaying, setTurntablePlaying] = useState(false);
  const [turntableMode, setTurntableMode] = useState<TurntableProbeMode>('active_axis');
  const [syncBothArms, setSyncBothArms] = useState(false);
  const [syncArmsMirror, setSyncArmsMirror] = useState(true);
  const [isolateAxisPreview, setIsolateAxisPreview] = useState(true);
  const [lockZeroDrag, setLockZeroDrag] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  // Mobile / portrait touch workspace state (< lg)
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'canvas' | 'layers' | 'inspector' | 'probe'>('canvas');
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);
  const touchGestureRef = useRef<{
    mode: 'none' | 'drag_layer' | 'pinch_pan';
    startDist: number;
    startZoom: number;
    startMidX: number;
    startMidY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  // Unified Scene-Gesture Editing Session inside Estudio (isolated from ±1 rig keyposes)
  const [sceneGestureSession, setSceneGestureSession] =
    useState<SceneGestureSession | null>(null);
  const [sceneCommitSignal, setSceneCommitSignal] =
    useState<SceneGestureCommitSignal | null>(null);
  const savedStudioSnapshotRef = useRef<{
    expr: ExpressionState;
    inspectorTab: InspectorTab;
  } | null>(null);

  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastRenderRef = useRef<RenderResult>({ slotBoxes: {}, hitOrder: [] });
  const panDragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const layerDragRef = useRef<{
    active: boolean;
    slot: RigSlotId;
    axis: PoseAxis;
    extreme: KeyExtreme;
    startClientX: number;
    startClientY: number;
    startDx: number;
    startDy: number;
    moved: boolean;
  } | null>(null);
  const elbowDragRef = useRef(false);

  useEffect(() => {
    if (
      pickingElbowPivot &&
      (section !== 'studio' ||
        armEditTarget !== 'forearm' ||
        (selectedSlot !== 'armRight' && selectedSlot !== 'armLeft'))
    ) {
      setPickingElbowPivot(false);
      elbowDragRef.current = false;
    }
  }, [pickingElbowPivot, section, armEditTarget, selectedSlot]);

  const frontBackPairs = useMemo<FrontBackPairInfo[]>(
    () =>
      bundle
        ? detectFrontBackPairs(
            bundle.capabilities.availableHeadSlots,
            bundle.capabilities.availableBodySlots,
            bundle.capabilities.customSlots
          )
        : [],
    [bundle]
  );

  const activeFrontBackPair = useMemo(
    () => findFrontBackPairForSelection(selectedSlots, frontBackPairs),
    [selectedSlots, frontBackPairs]
  );

  const activeSelectionSlots = selectedSlots.length > 0 ? selectedSlots : [selectedSlot];
  const isFaceContext =
    Boolean(sceneGestureSession) ||
    activeSelectionSlots.some(
      (s) =>
        s === 'faceGroup' ||
        s === 'nose' ||
        s === 'farEye' ||
        s === 'nearEye' ||
        s === 'farBrow' ||
        s === 'nearBrow' ||
        s === 'mole' ||
        s === 'faceHair' ||
        s === 'blush' ||
        s === 'foreheadShadow' ||
        s === 'sweatDrop' ||
        s === 'angerVein'
    );
  const isBodyGroupContext =
    Boolean(sceneGestureSession) ||
    activeSelectionSlots.some(
      (s) =>
        s === 'torso' ||
        s === 'torsoShadow' ||
        s === 'legs' ||
        s === 'armRight' ||
        s === 'armLeft' ||
        s === 'neck' ||
        s === 'neckShadow' ||
        s === 'neckBody' ||
        s === 'shirtBack' ||
        s === 'frontHair' ||
        s === 'backHair' ||
        s === 'middleLock' ||
        s === 'sideHairRight' ||
        s === 'sideHairLeft' ||
        s === 'cloak'
    );

  useEffect(() => {
    if (section !== 'studio' || sceneGestureSession) return;
    if (inspectorTab === 'expressions' && !isFaceContext) {
      setInspectorTab('poses');
    } else if (inspectorTab === 'bodyPhysics' && !isBodyGroupContext) {
      setInspectorTab('poses');
    }
  }, [section, sceneGestureSession, inspectorTab, isFaceContext, isBodyGroupContext]);

  // Empty-start boot: restore saved custom character from IndexedDB if present, otherwise start in PSD Importer
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const savedCharId = getActiveCharacterId();
        if (savedCharId) {
          const customData = await loadCustomCharacter(savedCharId);
          if (!cancelled && customData) {
            const restoredBundle = buildRigBundleFromRaw(
              customData.sourceName,
              true,
              customData.canvasWidth,
              customData.canvasHeight,
              customData.rawLayers,
              customData.rawImages,
              customData.slotMap,
              customData.rigDefinition
            );
            setBundle(restoredBundle);
            setProfile(customData.profile);
            setExpr((prev) => applyNeutralPoseForView(prev, restoredBundle));
            setSelectedSlot((prev) => clampSelectedSlotForBundle(prev, restoredBundle));
            setActiveCharIdState(customData.id);
            setSection('studio');
            return;
          }
        }
        if (!cancelled) {
          setActiveCharacterId('');
          setActiveCharIdState('');
          setBundle(null);
          setSection('psd');
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Error al restaurar personaje guardado.'
          );
          setSection('psd');
        }
      } finally {
        if (!cancelled) setBootingSaved(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Close character dropdown on outside click
  useEffect(() => {
    if (!charDropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      if (charMenuRef.current && !charMenuRef.current.contains(e.target as Node)) {
        setCharDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [charDropdownOpen]);

  // Persist profile edits to IndexedDB for saved custom characters
  useEffect(() => {
    if (bundle && activeCharacterId && bundle.rigDefinition.id === activeCharacterId) {
      const t = window.setTimeout(() => {
        updateCustomCharacterProfileOnly(activeCharacterId, profile);
      }, 350);
      return () => window.clearTimeout(t);
    }
  }, [profile, activeCharacterId, bundle]);

  const handleSelectCharacter = useCallback(async (targetId: string) => {
    setCharDropdownOpen(false);
    setTurntablePlaying(false);
    try {
      const data = await loadCustomCharacter(targetId);
      if (!data) return;
      const rebuilt = buildRigBundleFromRaw(
        data.sourceName,
        true,
        data.canvasWidth,
        data.canvasHeight,
        data.rawLayers,
        data.rawImages,
        data.slotMap,
        data.rigDefinition
      );
      setActiveCharacterId(data.id);
      setActiveCharIdState(data.id);
      setBundle(rebuilt);
      setProfile(data.profile);
      setHistoryPast([]);
      setHistoryFuture([]);
      setLastPsdImport(null);
      setExpr((prev) => applyNeutralPoseForView(prev, rebuilt));
      setSelectedSlot((prev) => clampSelectedSlotForBundle(prev, rebuilt));
      setSection((cur) => (cur === 'psd' ? 'studio' : cur));
    } catch {
      // ignore
    }
  }, []);

  const handleDeleteCharacter = useCallback(
    async (id: string) => {
      await deleteCustomCharacter(id);
      const nextList = loadCharacterIndex();
      setCharacterList(nextList);
      if (activeCharacterId === id) {
        if (nextList.length > 0) {
          await handleSelectCharacter(nextList[0].id);
        } else {
          setActiveCharacterId('');
          setActiveCharIdState('');
          setBundle(null);
          setLastPsdImport(null);
          setSection('psd');
        }
      }
    },
    [activeCharacterId, handleSelectCharacter]
  );

  // Persist shared Master Expression Library
  useEffect(() => {
    saveGestureLibrary(expressionLibrary);
  }, [expressionLibrary]);

  // Persist Taller de gestos animated gesture presets
  useEffect(() => {
    saveAnimatedGestureLibrary(animatedGestures);
  }, [animatedGestures]);

  const handleUpsertAnimatedGesture = useCallback((preset: AnimatedGesturePreset) => {
    setAnimatedGestures((prev) =>
      prev.some((p) => p.id === preset.id)
        ? prev.map((p) => (p.id === preset.id ? preset : p))
        : [...prev, preset]
    );
  }, []);

  const handleDeleteAnimatedGesture = useCallback((id: string) => {
    setAnimatedGestures((prev) => prev.filter((p) => p.isBuiltIn || p.id !== id));
  }, []);

  // Auto-dismiss transient project export/import banner
  useEffect(() => {
    if (!projectNotice) return;
    const t = window.setTimeout(() => setProjectNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [projectNotice]);

  const registerSceneSnapshotGetter = useCallback(
    (getter: (() => LiveSceneMediaSnapshot) | null) => {
      sceneSnapshotGetterRef.current = getter;
    },
    []
  );

  const handleExportProject = useCallback(async () => {
    if (projectExportBusy) return;
    setProjectExportBusy(true);
    try {
      const liveSnapshot = sceneSnapshotGetterRef.current
        ? sceneSnapshotGetterRef.current()
        : {
            scene: loadStoredSceneProject(),
            backgroundImageBlob: null,
            audioBlob: null,
          };

      const charName =
        characterList.find((c) => c.id === activeCharacterId)?.name ||
        bundle?.rigDefinition.name ||
        'Personaje';

      const customAnimated = animatedGestures.filter((g) => !g.isBuiltIn);
      const res = await exportProjectToZipBlob({
        bundle,
        profile,
        characterId: activeCharacterId,
        characterName: charName,
        scene: liveSnapshot.scene,
        expressionLibrary,
        customAnimatedGestures: customAnimated,
        backgroundImageBlob: liveSnapshot.backgroundImageBlob,
        audioBlob: liveSnapshot.audioBlob,
      });

      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);

      const extras = [
        res.spriteCount > 0 ? `${res.spriteCount} capas` : 'sin personaje',
        `escena "${liveSnapshot.scene.name}"`,
        `${expressionLibrary.length} expresiones`,
        customAnimated.length > 0 ? `${customAnimated.length} acciones propias` : null,
        res.includesBackground ? 'fondo' : null,
        res.includesAudio ? 'audio' : null,
      ]
        .filter(Boolean)
        .join(' · ');

      setProjectNotice({
        kind: 'ok',
        text: `Proyecto exportado (${res.filename}): ${extras}.${res.audioOmittedReason ? ` ${res.audioOmittedReason}` : ''}`,
      });
    } catch (err) {
      setProjectNotice({
        kind: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo exportar el archivo de proyecto.',
      });
    } finally {
      setProjectExportBusy(false);
    }
  }, [
    projectExportBusy,
    characterList,
    activeCharacterId,
    bundle,
    profile,
    expressionLibrary,
    animatedGestures,
  ]);

  const handleSelectProjectImportFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const parsed = await parseProjectArchiveInput(file);
        setPendingProjectImport({
          fileName: file.name,
          parsed,
          parseError: null,
        });
      } catch (err) {
        setPendingProjectImport({
          fileName: file.name,
          parsed: null,
          parseError:
            err instanceof Error
              ? err.message
              : 'No se pudo leer el archivo de proyecto.',
        });
      }
    },
    []
  );

  const handleConfirmProjectImport = useCallback(
    async (mode: ProjectImportConflictMode) => {
      if (!pendingProjectImport?.parsed || projectImportBusy) return;
      setProjectImportBusy(true);
      try {
        const hydrated = await applyParsedProjectArchive({
          parsed: pendingProjectImport.parsed,
          mode,
          currentActiveCharacterId: activeCharacterId,
          existingLibrary: expressionLibrary,
          existingAnimatedLibrary: animatedGestures,
        });

        saveStoredSceneProject(hydrated.scene);
        saveGestureLibrary(hydrated.expressionLibrary);
        saveAnimatedGestureLibrary(hydrated.animatedGestures);
        setExpressionLibrary(hydrated.expressionLibrary);
        setAnimatedGestures(hydrated.animatedGestures);
        setCharacterList(hydrated.characterList);
        setHistoryPast([]);
        setHistoryFuture([]);
        setLastPsdImport(null);
        setSceneGestureSession(null);

        if (hydrated.bundle && hydrated.profile) {
          setActiveCharIdState(hydrated.characterId);
          setBundle(hydrated.bundle);
          setProfile(hydrated.profile);
          setExpr((prev) => applyNeutralPoseForView(prev, hydrated.bundle!));
          setSelectedSlot((prev) => clampSelectedSlotForBundle(prev, hydrated.bundle!));
          setSection((cur) => (cur === 'psd' ? 'studio' : cur));
        }

        setExternalSceneLoad((prev) => ({
          seq: (prev?.seq || 0) + 1,
          scene: hydrated.scene,
          backgroundImageBlob: hydrated.backgroundImageBlob,
          audioBlob: hydrated.audioBlob,
        }));

        setPendingProjectImport(null);
        setProjectNotice({
          kind: 'ok',
          text:
            mode === 'update_current'
              ? `Proyecto actualizado desde "${pendingProjectImport.fileName}".`
              : `Copia de proyecto importada desde "${pendingProjectImport.fileName}".`,
        });
      } catch (err) {
        setPendingProjectImport((prev) =>
          prev
            ? {
                ...prev,
                parseError:
                  err instanceof Error
                    ? err.message
                    : 'Error al importar el proyecto.',
              }
            : null
        );
      } finally {
        setProjectImportBusy(false);
      }
    },
    [pendingProjectImport, projectImportBusy, activeCharacterId, expressionLibrary, animatedGestures]
  );

  const handleUpsertLibraryItem = useCallback((item: GestureAction) => {
    setExpressionLibrary((prev) => {
      const exists = prev.some((g) => g.id === item.id);
      return exists ? prev.map((g) => (g.id === item.id ? item : g)) : [...prev, item];
    });
  }, []);

  const handleDuplicateLibraryItem = useCallback((item: GestureAction) => {
    const copy: GestureAction = {
      ...item,
      id: `custom_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: `${item.name} (variante)`,
      isBuiltIn: false,
      patch: {
        ...item.patch,
        reactions: item.patch.reactions ? { ...item.patch.reactions } : undefined,
      },
    };
    setExpressionLibrary((prev) => [...prev, copy]);
    return copy;
  }, []);

  const handleDeleteLibraryItem = useCallback((id: string) => {
    setExpressionLibrary((prev) => prev.filter((g) => g.id !== id || g.isBuiltIn));
  }, []);

  const handleResetDefaultLibrary = useCallback(() => {
    setExpressionLibrary((prev) => {
      const customs = prev.filter((g) => !g.isBuiltIn);
      return [...DEFAULT_GESTURES, ...customs];
    });
  }, []);

  // Random natural blink timer
  useEffect(() => {
    if (!autoBlink) {
      setBlinkClosed(false);
      return;
    }
    let timerId = 0;
    let openTimerId = 0;
    const schedule = () => {
      const waitMs = 2400 + Math.random() * 2600;
      timerId = window.setTimeout(() => {
        setBlinkClosed(true);
        openTimerId = window.setTimeout(() => {
          setBlinkClosed(false);
          schedule();
        }, 120);
      }, waitMs);
    };
    schedule();
    return () => {
      window.clearTimeout(timerId);
      window.clearTimeout(openTimerId);
    };
  }, [autoBlink]);

  const turntablePlan = useMemo(
    () =>
      turntablePlaying
        ? resolveContextualTurntablePlan({
            mode: turntableMode,
            studioAxis,
            previewScope,
            inspectorMode,
            editAxis,
            riggedAxes: getRiggedAxesForView(profile, expr.ang),
          })
        : { primaryAxes: [] as PoseAxis[], includeHeadRoll: false, includeBodyRoll: false },
    [
      turntablePlaying,
      turntableMode,
      studioAxis,
      previewScope,
      inspectorMode,
      editAxis,
      profile,
      expr.ang,
    ]
  );
  const turntableActiveAxes = turntablePlan.primaryAxes;

  const liveTurntableState = useMemo(
    () =>
      resolveLiveTurntableExtreme({
        mode: turntableMode === 'active_axis' ? 'active_axis' : 'full_rig',
        studioAxis,
        previewScope,
        expr: {
          yaw: expr.yaw,
          pitch: expr.pitch,
          bodyTurn: expr.bodyTurn,
          bodyPitch: expr.bodyPitch,
        },
      }),
    [turntableMode, studioAxis, previewScope, expr.yaw, expr.pitch, expr.bodyTurn, expr.bodyPitch]
  );

  const handleToggleTurntable = () => {
    if (turntablePlaying) {
      setTurntablePlaying(false);
      setEditExtreme(liveTurntableState.extreme);
      if (liveTurntableState.targetAxis !== studioAxis) {
        setEditAxis((prev) =>
          liveTurntableState.targetAxis === 'pitch'
            ? prev === 'body' || prev === 'bodyPitch'
              ? 'bodyPitch'
              : 'pitch'
            : prev === 'body' || prev === 'bodyPitch'
              ? 'body'
              : 'yaw'
        );
      }
    } else {
      setTurntablePlaying(true);
    }
  };

  const profileRef = useRef(profile);
  profileRef.current = profile;

  // Turntable playback loop (-1 -> 0 -> +1)
  useEffect(() => {
    if (!turntablePlaying) return;
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      setExpr((prev) => ({
        ...prev,
        ...evaluateTurntableTickPatch({
          mode: turntableMode,
          elapsedSec: t,
          studioAxis,
          previewScope,
          inspectorMode,
          editAxis,
          riggedAxes: getRiggedAxesForView(profileRef.current, prev.ang),
          prev,
          isolateAxisPreview,
        }),
      }));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    turntablePlaying,
    turntableMode,
    studioAxis,
    previewScope,
    inspectorMode,
    editAxis,
    isolateAxisPreview,
  ]);

  const effectiveExpr = useMemo<ExpressionState>(() => {
    if (!blinkClosed || !bundle || bundle.capabilities.eyeStates.length === 0) return expr;
    const closedEye = bundle.capabilities.closedEyeStates[0] || 'Closed';
    return { ...expr, eyeR: closedEye, eyeL: closedEye };
  }, [expr, blinkClosed, bundle]);

  // Paint canvas whenever state/profile/view updates
  const redrawStage = useCallback(() => {
    const cv = stageCanvasRef.current;
    if (!cv || !bundle) return;
    const hideStageSelection = Boolean(sceneGestureSession) || inspectorMode === 'groups';
    lastRenderRef.current = paintRigStage(cv, bundle, effectiveExpr, profile, {
      view: effectiveExpr.view,
      zoomMultiplier: zoom,
      panX: pan.x,
      panY: pan.y,
      onionSkinZero: sceneGestureSession ? false : onionSkinZero,
      showGizmo: hideStageSelection ? false : showGizmo,
      selectedSlot: hideStageSelection ? undefined : selectedSlot,
      armEditTarget: hideStageSelection ? undefined : armEditTarget,
      pickingElbowPivot: sceneGestureSession ? false : pickingElbowPivot,
      hideHair,
      hiddenSlots,
    });
  }, [
    bundle,
    effectiveExpr,
    profile,
    zoom,
    pan,
    onionSkinZero,
    showGizmo,
    selectedSlot,
    armEditTarget,
    pickingElbowPivot,
    hideHair,
    hiddenSlots,
    sceneGestureSession,
    inspectorMode,
  ]);

  useEffect(() => {
    setHiddenSlots(new Set());
  }, [activeCharacterId]);

  useEffect(() => {
    if (section !== 'studio') return;
    redrawStage();
  }, [section, redrawStage]);

  // ResizeObserver for crisp stage rendering
  useEffect(() => {
    const cv = stageCanvasRef.current;
    if (!cv || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => redrawStage());
    obs.observe(cv);
    return () => obs.disconnect();
  }, [redrawStage]);

  const commitProfileChange = useCallback(
    (updater: (prev: RigPoseProfile) => RigPoseProfile, coalesceKey?: string) => {
      const now = Date.now();
      const shouldCoalesce =
        Boolean(coalesceKey) &&
        lastCoalesceRef.current.key === coalesceKey &&
        now - lastCoalesceRef.current.ts < 450;

      lastCoalesceRef.current = { key: coalesceKey || '', ts: now };

      setProfile((prev) => {
        const next = updater(prev);
        if (!shouldCoalesce) {
          setHistoryPast((past) => [...past.slice(-59), prev]);
          setHistoryFuture([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setProfile((cur) => {
        setHistoryFuture((fut) => [cur, ...fut.slice(0, 59)]);
        return previous;
      });
      lastCoalesceRef.current = { key: '', ts: 0 };
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setProfile((cur) => {
        setHistoryPast((past) => [...past.slice(-59), cur]);
        return next;
      });
      lastCoalesceRef.current = { key: '', ts: 0 };
      return fut.slice(1);
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        const inputType = (target as HTMLInputElement).type;
        if (inputType !== 'range') return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const updateExpr = useCallback((patch: Partial<ExpressionState>) => {
    setExpr((prev) => ({ ...prev, ...patch }));
    if (patch.mouthMode && patch.mouthMode !== 'rest') {
      const chosenChart = patch.mouthMode;
      setSceneGestureSession((prev) =>
        prev
          ? {
              ...prev,
              gesture: {
                ...prev.gesture,
                patch: { ...prev.gesture.patch, mouthChart: chosenChart },
              },
            }
          : null
      );
    }
  }, []);

  const restoreStudioAfterSceneEdit = useCallback(() => {
    setTurntablePlaying(false);
    const snap = savedStudioSnapshotRef.current;
    if (snap) {
      setExpr(snap.expr);
      setInspectorTab(snap.inspectorTab);
      savedStudioSnapshotRef.current = null;
    }
    setSceneGestureSession(null);
  }, []);

  const navigateSection = useCallback(
    (nextSection: TopSection) => {
      if (sceneGestureSession && nextSection !== 'studio') {
        restoreStudioAfterSceneEdit();
      }
      setSection(nextSection);
    },
    [sceneGestureSession, restoreStudioAfterSceneEdit]
  );

  const handleStartSceneGestureEdit = useCallback(
    (req: SceneGestureEditRequest) => {
      setTurntablePlaying(false);
      if (!savedStudioSnapshotRef.current) {
        savedStudioSnapshotRef.current = { expr, inspectorTab };
      }
      const patch = gestureToExpressionPatch(
        req.gesture,
        bundle?.capabilities,
        req.previewAng,
        bundle?.rigDefinition
      );
      setExpr({
        ...DEFAULT_EXPRESSION,
        ...patch,
        ang: req.previewAng,
        flipX: req.previewFlipX,
        preserveMoleSide: true,
        view: req.previewFraming || 'bust',
      });
      setSceneGestureSession({
        gesture: req.gesture,
        sceneName: req.sceneName,
        targetBeatId: req.targetBeatId,
        isNew: req.isNew,
        isMasterOverride: req.isMasterOverride,
      });
      setInspectorTab((cur) => (cur === 'bodyPhysics' ? 'bodyPhysics' : 'expressions'));
      setSection('studio');
    },
    [expr, inspectorTab, bundle?.capabilities, bundle?.rigDefinition]
  );

  const handleCancelSceneGestureEdit = useCallback(() => {
    restoreStudioAfterSceneEdit();
    setSection('scene');
  }, [restoreStudioAfterSceneEdit]);

  const handleCommitSceneGestureEdit = useCallback(
    (mode: 'save_scene' | 'save_library') => {
      if (!sceneGestureSession) return;
      const g = sceneGestureSession.gesture;
      const finalMouthChart =
        expr.mouthMode !== 'rest' ? expr.mouthMode : g.patch.mouthChart;
      const finalId =
        mode === 'save_library' && g.id.startsWith('scene_')
          ? `custom_${Date.now()}`
          : g.id;
      const savedGesture = captureExpressionAsGesture(expr, g.name, g.category, {
        id: finalId,
        isBuiltIn: mode === 'save_library' ? g.isBuiltIn : false,
        description: g.description,
        entryDynamic: g.entryDynamic,
        entryFrames: g.entryFrames,
        mouthChart: finalMouthChart,
      });
      if (mode === 'save_library') {
        handleUpsertLibraryItem(savedGesture);
      }
      setSceneCommitSignal({
        nonce: Date.now(),
        action: mode,
        gesture: savedGesture,
        targetBeatId: sceneGestureSession.targetBeatId,
      });
      restoreStudioAfterSceneEdit();
      setSection('scene');
    },
    [sceneGestureSession, expr, handleUpsertLibraryItem, restoreStudioAfterSceneEdit]
  );

  const handleRevertSceneGestureEdit = useCallback(() => {
    if (!sceneGestureSession) return;
    setSceneCommitSignal({
      nonce: Date.now(),
      action: 'revert',
      gesture: sceneGestureSession.gesture,
      targetBeatId: sceneGestureSession.targetBeatId,
    });
    restoreStudioAfterSceneEdit();
    setSection('scene');
  }, [sceneGestureSession, restoreStudioAfterSceneEdit]);

  const customSlotMap = useMemo(
    () => new Map((bundle?.capabilities.customSlots || []).map((c) => [c.id, c])),
    [bundle?.capabilities.customSlots]
  );

  const buildAxisPreviewPatch = (
    axis: PoseAxis,
    val: number,
    isolate: boolean
  ): Partial<ExpressionState> => {
    if (axis === 'yaw') return isolate ? { yaw: val, pitch: 0 } : { yaw: val };
    if (axis === 'pitch') return isolate ? { pitch: val, yaw: 0 } : { pitch: val };
    if (axis === 'bodyPitch') return isolate ? { bodyPitch: val, bodyTurn: 0 } : { bodyPitch: val };
    return isolate ? { bodyTurn: val, bodyPitch: 0 } : { bodyTurn: val };
  };

  const handleAxisChange = (nextAxis: PoseAxis) => {
    setTurntablePlaying(false);
    setEditAxis(nextAxis);
    setAutoRigNotice(null);
    const val = editExtreme === 'plus1' ? 1 : editExtreme === 'minus1' ? -1 : 0;
    updateExpr(buildAxisPreviewPatch(nextAxis, val, isolateAxisPreview));

    const customDef = customSlotMap.get(selectedSlot);
    const isCurrentBody = customDef
      ? customDef.axisGroup === 'body'
      : selectedSlot in BODY_SLOT_META;

    const isNextBodyAxis = nextAxis === 'body' || nextAxis === 'bodyPitch';
    if (isNextBodyAxis && !isCurrentBody) {
      const nextSlot = bundle?.capabilities.availableBodySlots[0] || 'torso';
      setSelectedSlot(nextSlot);
      setSelectedSlots([nextSlot]);
      setSyncBothArms(false);
    } else if (!isNextBodyAxis && isCurrentBody) {
      const nextSlot = bundle?.capabilities.availableHeadSlots[0] || 'headBase';
      setSelectedSlot(nextSlot);
      setSelectedSlots([nextSlot]);
      setSyncBothArms(false);
    }
  };

  const snapToKeyExtreme = (axis: PoseAxis, extreme: KeyExtreme) => {
    setTurntablePlaying(false);
    setEditAxis(axis);
    setEditExtreme(extreme);
    setAutoRigNotice(null);
    const val = extreme === 'plus1' ? 1 : extreme === 'minus1' ? -1 : 0;
    updateExpr(buildAxisPreviewPatch(axis, val, isolateAxisPreview));
  };

  const handleStudioAxisChange = (nextStudioAxis: StudioAxis) => {
    setTurntablePlaying(false);
    setAutoRigNotice(null);
    const customDef = customSlotMap.get(selectedSlot);
    const isCurrentBody = customDef ? customDef.axisGroup === 'body' : selectedSlot in BODY_SLOT_META;
    const mappedEditAxis: PoseAxis = isCurrentBody
      ? nextStudioAxis === 'pitch'
        ? 'bodyPitch'
        : 'body'
      : nextStudioAxis;
    setEditAxis(mappedEditAxis);
    const val = editExtreme === 'plus1' ? 1 : editExtreme === 'minus1' ? -1 : 0;
    updateExpr(buildUnifiedAxisPreviewPatch(nextStudioAxis, val, previewScope, isolateAxisPreview));
  };

  const handleStudioExtremeChange = (nextExtreme: KeyExtreme) => {
    setTurntablePlaying(false);
    setEditExtreme(nextExtreme);
    setAutoRigNotice(null);
    const val = nextExtreme === 'plus1' ? 1 : nextExtreme === 'minus1' ? -1 : 0;
    updateExpr(buildUnifiedAxisPreviewPatch(studioAxis, val, previewScope, isolateAxisPreview));
  };

  const handlePreviewScopeChange = (nextScope: StudioPreviewScope) => {
    setTurntablePlaying(false);
    setPreviewScope(nextScope);
    const val = editExtreme === 'plus1' ? 1 : editExtreme === 'minus1' ? -1 : 0;
    updateExpr(buildUnifiedAxisPreviewPatch(studioAxis, val, nextScope, isolateAxisPreview));
  };

  const handleSelectSlot = (
    slot: RigSlotId,
    evt?: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }
  ) => {
    const customDef = customSlotMap.get(slot);
    const isBody = customDef ? customDef.axisGroup === 'body' : slot in BODY_SLOT_META;
    const additive = Boolean(evt?.ctrlKey || evt?.metaKey || evt?.shiftKey);

    if (additive) {
      setSelectedSlots((prev) => {
        if (evt?.ctrlKey || evt?.metaKey) {
          if (prev.includes(slot)) {
            const next = prev.filter((s) => s !== slot);
            if (next.length === 0) return prev;
            if (selectedSlot === slot) setSelectedSlot(next[next.length - 1]);
            return next;
          }
          setSelectedSlot(slot);
          return [...prev, slot];
        }
        // Shift-click: add to selection cleanly
        setSelectedSlot(slot);
        return prev.includes(slot) ? prev : [...prev, slot];
      });
      setInspectorMode('piece');
    } else {
      setSelectedSlot(slot);
      setSelectedSlots([slot]);
      if (slot !== 'armRight' && slot !== 'armLeft') {
        setSyncBothArms(false);
      }
      setInspectorMode('piece');
    }

    setAutoRigNotice(null);

    if (isBody) {
      setEditAxis((cur) => mapAxisPreservingOrientation(cur, 'body'));
    } else if (slot === 'neck' || slot === 'neckShadow') {
      // Mantener la familia de ejes actual:
      // - Si está en body / bodyPitch, permanece allí para calibrar Ajuste cervical sin saltar a Cabeza.
      // - Si está en yaw / pitch, permanece allí para calibrar Cuello de Cabeza.
    } else if ((editAxis === 'body' || editAxis === 'bodyPitch') && !additive) {
      const nextAxis = mapAxisPreservingOrientation(editAxis, 'head');
      setEditAxis(nextAxis);
    }
  };

  const handleSelectGroupSlots = (slots: RigSlotId[]) => {
    if (slots.length === 0) return;
    setSelectedSlots(slots);
    setSelectedSlot(slots[0]);
    setSyncBothArms(false);
    setInspectorMode('piece');
    setAutoRigNotice(null);
  };

  const handleSelectQuickGroup = (group: OutlinerQuickGroup) => {
    if (!bundle) return;
    const slots = getOutlinerQuickGroupSlots(
      group,
      bundle.capabilities.availableHeadSlots,
      expr.ang
    );
    if (slots.length === 0) return;
    setEditAxis((cur) => mapAxisPreservingOrientation(cur, 'head'));
    setSelectedSlots(slots);
    setSelectedSlot(slots[0]);
    setSyncBothArms(false);
    setAutoRigNotice(null);
    setInspectorTab('poses');
    setInspectorMode('piece');
  };

  const handleClearMultiSelect = () => {
    setSelectedSlots([selectedSlot]);
    setSyncBothArms(false);
  };

  const updateBodyPoseForCurrentView = (
    prev: RigPoseProfile,
    updater: (bk: RigPoseProfile['bodyPose']) => RigPoseProfile['bodyPose']
  ) => {
    const curBk = getBodyPoseKeys(prev, expr.ang);
    const updatedBk = updater(curBk);
    const bodyPoseByView = {
      ...(prev.bodyPoseByView || {}),
      [expr.ang]: updatedBk,
    };
    const bodyPose = expr.ang === 'q3' ? updatedBk : prev.bodyPose;
    return {
      ...prev,
      bodyPose,
      bodyPoseByView,
    };
  };

  const updateCustomBodyPoseForCurrentView = (
    prev: RigPoseProfile,
    updater: (customMap: Record<KeyExtreme, Record<string, LayerKeyTransform>>) => Record<KeyExtreme, Record<string, LayerKeyTransform>>
  ) => {
    return updateBodyPoseForCurrentView(prev, (bk) => ({
      ...bk,
      custom: updater(
        (bk.custom as Record<KeyExtreme, Record<string, LayerKeyTransform>>) ||
          ({ minus1: {}, zero: {}, plus1: {} } as Record<
            KeyExtreme,
            Record<string, LayerKeyTransform>
          >)
      ),
    }));
  };

  const updateBodyPitchForCurrentView = (
    prev: RigPoseProfile,
    updater: (bk: NonNullable<RigPoseProfile['bodyPitch']>) => NonNullable<RigPoseProfile['bodyPitch']>
  ) => {
    const curBk = getBodyPitchKeys(prev, expr.ang);
    const updatedBk = updater(curBk);
    const bodyPitchByView = {
      ...(prev.bodyPitchByView || {}),
      [expr.ang]: updatedBk,
    };
    const bodyPitch = expr.ang === 'q3' ? updatedBk : prev.bodyPitch;
    return {
      ...prev,
      bodyPitch,
      bodyPitchByView,
    };
  };

  const updateCustomBodyPitchForCurrentView = (
    prev: RigPoseProfile,
    updater: (customMap: Record<KeyExtreme, Record<string, LayerKeyTransform>>) => Record<KeyExtreme, Record<string, LayerKeyTransform>>
  ) => {
    return updateBodyPitchForCurrentView(prev, (bk) => ({
      ...bk,
      custom: updater(
        (bk.custom as Record<KeyExtreme, Record<string, LayerKeyTransform>>) ||
          ({ minus1: {}, zero: {}, plus1: {} } as Record<
            KeyExtreme,
            Record<string, LayerKeyTransform>
          >)
      ),
    }));
  };

  const handleUpdateTransform = (
    axis: PoseAxis,
    extreme: KeyExtreme,
    slot: RigSlotId,
    patch: Partial<LayerKeyTransform>,
    coalesce = true,
    markManual = true
  ) => {
    const effectivePatch: Partial<LayerKeyTransform> =
      markManual && patch.editedManually === undefined
        ? { ...patch, editedManually: true }
        : patch;
    // Snap preview to the edited keyframe (minus1, zero, or plus1) so user sees live sculpting immediately
    const curAxisVal =
      axis === 'yaw'
        ? expr.yaw
        : axis === 'pitch'
          ? expr.pitch
          : axis === 'bodyPitch'
            ? (expr.bodyPitch ?? 0)
            : expr.bodyTurn;
    const targetVal = extreme === 'plus1' ? 1 : extreme === 'minus1' ? -1 : 0;
    const orthVal =
      axis === 'yaw'
        ? expr.pitch
        : axis === 'pitch'
          ? expr.yaw
          : axis === 'bodyPitch'
            ? expr.bodyTurn
            : (expr.bodyPitch ?? 0);
    const needsSnap =
      extreme === 'zero'
        ? Math.abs(curAxisVal) >= 0.04
        : Math.abs(curAxisVal) < 0.05 || Math.sign(curAxisVal) !== targetVal;
    const needsIsolate = isolateAxisPreview && Math.abs(orthVal) >= 0.04;
    if (needsSnap || needsIsolate) {
      setTurntablePlaying(false);
      updateExpr(buildAxisPreviewPatch(axis, targetVal, isolateAxisPreview));
    }

    const coalesceKey = coalesce ? `${expr.ang}:${axis}:${extreme}:${slot}` : undefined;
    const customDef = customSlotMap.get(slot);
    const activePairSync =
      activeFrontBackPair && activeFrontBackPair.frontSlot === slot
        ? activeFrontBackPair
        : null;

    const buildSyncedCompanionPatch = (
      frontBefore: LayerKeyTransform,
      frontAfter: LayerKeyTransform,
      companionBefore: LayerKeyTransform,
      shareHorizontalScale: boolean
    ): LayerKeyTransform => {
      const nextComp: LayerKeyTransform = {
        ...companionBefore,
        ...(effectivePatch.editedManually !== undefined
          ? { editedManually: effectivePatch.editedManually }
          : {}),
      };
      if (effectivePatch.dx !== undefined) {
        const parallaxDx = companionBefore.dx - frontBefore.dx;
        nextComp.dx = Math.round((frontAfter.dx + parallaxDx) * 100) / 100;
      }
      if (effectivePatch.dy !== undefined) {
        const deltaDy = frontAfter.dy - frontBefore.dy;
        nextComp.dy = Math.round((companionBefore.dy + deltaDy) * 100) / 100;
      }
      if (effectivePatch.scaleX !== undefined && shareHorizontalScale) {
        nextComp.scaleX = Math.round(Math.min(frontAfter.scaleX, 1) * 1000) / 1000;
      }
      if (effectivePatch.scaleY !== undefined) {
        const ratioY =
          Math.abs(frontBefore.scaleY) > 0.01 ? frontAfter.scaleY / frontBefore.scaleY : 1;
        nextComp.scaleY = Math.round(Math.max(0.5, Math.min(1.5, companionBefore.scaleY * ratioY)) * 1000) / 1000;
      }
      if (effectivePatch.rotation !== undefined) {
        const deltaRot = frontAfter.rotation - frontBefore.rotation;
        nextComp.rotation = Math.round((companionBefore.rotation + deltaRot) * 100) / 100;
      }
      if (effectivePatch.curve !== undefined) nextComp.curve = effectivePatch.curve;
      if (effectivePatch.midRatio !== undefined) nextComp.midRatio = effectivePatch.midRatio;
      return nextComp;
    };

    commitProfileChange((prev) => {
      const next = { ...prev, updatedAt: new Date().toISOString() };

      if (customDef) {
        if (axis === 'body' || axis === 'bodyPitch') {
          const updaterFn =
            axis === 'bodyPitch'
              ? updateCustomBodyPitchForCurrentView
              : updateCustomBodyPoseForCurrentView;
          return updaterFn(prev, (curCustom) => {
            const curExt = curCustom[extreme] || {};
            const baseT = curExt[slot] || { ...NEUTRAL_TRANSFORM, pivot9: customDef.defaultPivot9 };
            const frontAfter = { ...baseT, ...effectivePatch };
            const nextExt: Record<string, LayerKeyTransform> = {
              ...curExt,
              [slot]: frontAfter,
            };
            if (activePairSync) {
              const backDef = customSlotMap.get(activePairSync.backSlot);
              const backBefore = curExt[activePairSync.backSlot] || {
                ...NEUTRAL_TRANSFORM,
                pivot9: backDef?.defaultPivot9 || 'middle-center',
              };
              nextExt[activePairSync.backSlot] = buildSyncedCompanionPatch(
                baseT,
                frontAfter,
                backBefore,
                activePairSync.shareHorizontalScale
              );
            }
            return {
              ...curCustom,
              [extreme]: nextExt,
            };
          });
        }
        const mapKey = getProfileMapKey(expr.ang, axis);
        const curMap = prev[mapKey] || {
          minus1: neutralHeadMap(),
          zero: neutralHeadMap(),
          plus1: neutralHeadMap(),
        };
        const curCustom = curMap.custom || {};
        const curExt = curCustom[extreme] || {};
        const baseT = curExt[slot] || { ...NEUTRAL_TRANSFORM, pivot9: customDef.defaultPivot9 };
        const frontAfter = { ...baseT, ...effectivePatch };
        const nextExt: Record<string, LayerKeyTransform> = {
          ...curExt,
          [slot]: frontAfter,
        };
        if (activePairSync) {
          const backDef = customSlotMap.get(activePairSync.backSlot);
          const backBefore = curExt[activePairSync.backSlot] || {
            ...NEUTRAL_TRANSFORM,
            pivot9: backDef?.defaultPivot9 || 'middle-center',
          };
          nextExt[activePairSync.backSlot] = buildSyncedCompanionPatch(
            baseT,
            frontAfter,
            backBefore,
            activePairSync.shareHorizontalScale
          );
        }
        next[mapKey] = {
          ...curMap,
          custom: {
            ...curCustom,
            [extreme]: nextExt,
          },
        };
        return next;
      }

      if (axis === 'body' || axis === 'bodyPitch') {
        const bSlot = slot as BodySlotId;
        const applyBodySlotEdit = <T extends { minus1: typeof prev.bodyPose.minus1; zero?: typeof prev.bodyPose.zero; plus1: typeof prev.bodyPose.plus1 }>(curBk: T): T => {
          const curExtMap = curBk[extreme] || neutralBodyMap();
          const frontBefore = curExtMap[bSlot] || NEUTRAL_TRANSFORM;
          const nextSlotT = { ...frontBefore, ...effectivePatch };
          const nextExtMap = {
            ...curExtMap,
            [bSlot]: nextSlotT,
          };
          if (activePairSync) {
            const compIds = [activePairSync.backSlot, ...activePairSync.middleSlots] as BodySlotId[];
            for (const cid of compIds) {
              const compBefore = curExtMap[cid] || NEUTRAL_TRANSFORM;
              nextExtMap[cid] = buildSyncedCompanionPatch(
                frontBefore,
                nextSlotT,
                compBefore,
                activePairSync.shareHorizontalScale
              );
            }
          }
          // Symmetric dual-arm editing: mirror/copy absolute values directly (never compound deltas)
          if (syncBothArms && markManual && (bSlot === 'armRight' || bSlot === 'armLeft')) {
            const oppSlot: BodySlotId = bSlot === 'armRight' ? 'armLeft' : 'armRight';
            nextExtMap[oppSlot] = applyLinkedArmTransform(
              nextSlotT,
              syncArmsMirror,
              effectivePatch.editedManually
            );
          }
          return {
            ...curBk,
            [extreme]: nextExtMap,
          };
        };
        return axis === 'bodyPitch'
          ? updateBodyPitchForCurrentView(prev, applyBodySlotEdit)
          : updateBodyPoseForCurrentView(prev, applyBodySlotEdit);
      }

      const hSlot = slot as HeadSlotId;
      const mapKey = getProfileMapKey(expr.ang, axis);
      const curMap = prev[mapKey] || {
        minus1: neutralHeadMap(),
        zero: neutralHeadMap(),
        plus1: neutralHeadMap(),
      };
      const curExtMap = curMap[extreme] || neutralHeadMap();
      const frontBefore = curExtMap[hSlot] || NEUTRAL_TRANSFORM;
      const nextSlotT = { ...frontBefore, ...effectivePatch };
      const nextExtMap = {
        ...curExtMap,
        [hSlot]: nextSlotT,
      };
      if (activePairSync) {
        const compIds = [activePairSync.backSlot, ...activePairSync.middleSlots] as HeadSlotId[];
        for (const cid of compIds) {
          const compBefore = curExtMap[cid] || NEUTRAL_TRANSFORM;
          nextExtMap[cid] = buildSyncedCompanionPatch(
            frontBefore,
            nextSlotT,
            compBefore,
            activePairSync.shareHorizontalScale
          );
        }
      }

      next[mapKey] = {
        ...curMap,
        [extreme]: nextExtMap,
      };
      return next;
    }, coalesceKey);
  };

  const handleMirrorToOpposite = (
    axis: PoseAxis,
    fromExtreme: KeyExtreme,
    slotOrSlots: RigSlotId | RigSlotId[]
  ) => {
    const rawSlots = Array.isArray(slotOrSlots) ? slotOrSlots : [slotOrSlots];
    if (fromExtreme === 'zero' || rawSlots.length === 0) return;
    const toExtreme: KeyExtreme = fromExtreme === 'plus1' ? 'minus1' : 'plus1';

    const availableSet = new Set<string>([
      ...(bundle?.capabilities.availableHeadSlots || []),
      ...(bundle?.capabilities.availableBodySlots || []),
      ...(bundle?.rigDefinition?.customSlots || []).map((c) => c.id),
    ]);
    // Expand separated shadow children (e.g. torso → torsoShadow, neck → neckShadow)
    // and any active front/back pair companions (e.g. frontHair → backHair).
    const expanded = expandMirrorSlots(rawSlots, availableSet);
    const allSlotsSet = new Set<RigSlotId>(expanded);
    if (activeFrontBackPair) {
      for (const s of rawSlots) {
        if (activeFrontBackPair.frontSlot === s) {
          allSlotsSet.add(activeFrontBackPair.backSlot);
          for (const mid of activeFrontBackPair.middleSlots) {
            allSlotsSet.add(mid);
          }
        }
      }
    }
    const allSlots = Array.from(allSlotsSet);

    const customSlotsList = allSlots.filter((s) => customSlotMap.has(s));
    const standardSlotsList = allSlots.filter((s) => !customSlotMap.has(s));

    commitProfileChange((prev) => {
      let next = { ...prev, updatedAt: new Date().toISOString() };

      if (axis === 'body' || axis === 'bodyPitch') {
        const standardBodySlots = standardSlotsList.filter((s) => s in BODY_SLOT_META);
        if (standardBodySlots.length > 0) {
          const applyStandardBodyMirror = <
            T extends {
              minus1: typeof prev.bodyPose.minus1;
              zero?: typeof prev.bodyPose.zero;
              plus1: typeof prev.bodyPose.plus1;
            },
          >(
            curBk: T
          ): T => ({
            ...curBk,
            [toExtreme]: mirrorKeymapToOpposite(
              curBk[fromExtreme],
              curBk[toExtreme],
              standardBodySlots,
              axis
            ) as T['plus1'],
          });
          next =
            axis === 'bodyPitch'
              ? updateBodyPitchForCurrentView(next, applyStandardBodyMirror)
              : updateBodyPoseForCurrentView(next, applyStandardBodyMirror);
        }

        if (customSlotsList.length > 0) {
          const updaterFn =
            axis === 'bodyPitch'
              ? updateCustomBodyPitchForCurrentView
              : updateCustomBodyPoseForCurrentView;
          next = updaterFn(next, (curCustom) => ({
            ...curCustom,
            [toExtreme]: mirrorKeymapToOpposite(
              curCustom[fromExtreme] || {},
              curCustom[toExtreme] || {},
              customSlotsList,
              axis,
              (slot) => ({
                ...NEUTRAL_TRANSFORM,
                pivot9: customSlotMap.get(slot)?.defaultPivot9 || 'middle-center',
              })
            ) as Record<string, LayerKeyTransform>,
          }));
        }
        return next;
      }

      const mapKey = getProfileMapKey(expr.ang, axis);
      const curMap = next[mapKey] || {
        minus1: neutralHeadMap(),
        zero: neutralHeadMap(),
        plus1: neutralHeadMap(),
      };
      const curCustom = curMap.custom || {};
      const standardHeadSlots = standardSlotsList.filter((s) => !(s in BODY_SLOT_META));
      const nextToStandard =
        standardHeadSlots.length > 0
          ? (mirrorKeymapToOpposite(
              curMap[fromExtreme],
              curMap[toExtreme],
              standardHeadSlots,
              axis
            ) as typeof curMap.plus1)
          : curMap[toExtreme];
      const nextToCustom =
        customSlotsList.length > 0
          ? (mirrorKeymapToOpposite(
              curCustom[fromExtreme] || {},
              curCustom[toExtreme] || {},
              customSlotsList,
              axis,
              (slot) => ({
                ...NEUTRAL_TRANSFORM,
                pivot9: customSlotMap.get(slot)?.defaultPivot9 || 'middle-center',
              })
            ) as Record<string, LayerKeyTransform>)
          : curCustom[toExtreme];

      next[mapKey] = {
        ...curMap,
        [toExtreme]: nextToStandard,
        ...(customSlotsList.length > 0
          ? {
              custom: {
                ...curCustom,
                [toExtreme]: nextToCustom,
              },
            }
          : {}),
      };
      return next;
    });
  };

  const handleToggleEditedManually = (
    axis: PoseAxis,
    extreme: KeyExtreme,
    slot: RigSlotId,
    edited: boolean
  ) => {
    handleUpdateTransform(axis, extreme, slot, { editedManually: edited }, false, false);
    if (!edited) setAutoRigNotice(null);
  };

  const handleApplyRelativeMultiDelta = (delta: RelativeMultiDelta) => {
    const targets = selectedSlots.length > 0 ? selectedSlots : [selectedSlot];
    const axis = editAxis;
    const extreme = editExtreme;
    const hasBodyTargets = targets.some((s) => {
      const customDef = customSlotMap.get(s);
      return customDef ? customDef.axisGroup === 'body' : s in BODY_SLOT_META;
    });
    const hasHeadTargets = targets.some((s) => {
      const customDef = customSlotMap.get(s);
      return customDef ? customDef.axisGroup === 'head' : s in HEAD_SLOT_META;
    });

    commitProfileChange((prev) => {
      let next = { ...prev, updatedAt: new Date().toISOString() };

      if (hasBodyTargets) {
        const applyRelative = <T extends { minus1: typeof next.bodyPose.minus1; zero?: typeof next.bodyPose.zero; plus1: typeof next.bodyPose.plus1; custom?: typeof next.bodyPose.custom }>(curBk: T): T => {
          const curExt = { ...(curBk[extreme] || neutralBodyMap()) };
          const curCustom = {
            ...((curBk.custom as Record<KeyExtreme, Record<string, LayerKeyTransform>>) || {
              minus1: {},
              zero: {},
              plus1: {},
            }),
          };
          const curCustomExt = { ...(curCustom[extreme] || {}) };
          for (const slot of targets) {
            const customDef = customSlotMap.get(slot);
            if (customDef) {
              if (customDef.axisGroup !== 'body') continue;
              const base = curCustomExt[slot] || {
                ...NEUTRAL_TRANSFORM,
                pivot9: customDef.defaultPivot9,
              };
              curCustomExt[slot] = applyRelativeTransformDelta(base, delta);
            } else if (slot in BODY_SLOT_META) {
              const bSlot = slot as BodySlotId;
              const isSymmetricArmDelta =
                delta.mirrorArms && (bSlot === 'armRight' || bSlot === 'armLeft');
              const sign = bSlot === 'armRight' ? -1 : 1;
              const effDelta = isSymmetricArmDelta
                ? {
                    ...delta,
                    dx: delta.dx !== undefined ? delta.dx * sign : undefined,
                    rotDelta: delta.rotDelta !== undefined ? delta.rotDelta * sign : undefined,
                  }
                : delta;
              curExt[bSlot] = applyRelativeTransformDelta(curExt[bSlot], effDelta);
            }
          }
          return {
            ...curBk,
            [extreme]: curExt,
            custom: {
              ...curCustom,
              [extreme]: curCustomExt,
            },
          };
        };
        next =
          axis === 'bodyPitch'
            ? updateBodyPitchForCurrentView(next, applyRelative)
            : updateBodyPoseForCurrentView(next, applyRelative);
      }

      if (hasHeadTargets) {
        const headAxis = axis === 'pitch' || axis === 'bodyPitch' ? 'pitch' : 'yaw';
        const mapKey = getProfileMapKey(expr.ang, headAxis);
        const curMap = next[mapKey] || {
          minus1: neutralHeadMap(),
          zero: neutralHeadMap(),
          plus1: neutralHeadMap(),
        };
        const curExt = { ...(curMap[extreme] || neutralHeadMap()) };
        const curCustom = { ...(curMap.custom || {}) };
        const curCustomExt = { ...(curCustom[extreme] || {}) };
        for (const slot of targets) {
          const customDef = customSlotMap.get(slot);
          if (customDef) {
            if (customDef.axisGroup !== 'head') continue;
            const base = curCustomExt[slot] || {
              ...NEUTRAL_TRANSFORM,
              pivot9: customDef.defaultPivot9,
            };
            curCustomExt[slot] = applyRelativeTransformDelta(base, delta);
          } else if (slot in HEAD_SLOT_META) {
            const hSlot = slot as HeadSlotId;
            curExt[hSlot] = applyRelativeTransformDelta(curExt[hSlot], delta);
          }
        }
        next[mapKey] = {
          ...curMap,
          [extreme]: curExt,
          custom: {
            ...curCustom,
            [extreme]: curCustomExt,
          },
        };
      }
      return next;
    });
  };

  const handleSuggestFullPose = (axis: PoseAxis, extreme: KeyExtreme) => {
    if (!bundle) return;
    if (extreme !== 'zero') {
      snapToKeyExtreme(axis, extreme);
    }

    const hasMulti = selectedSlots.length > 1;
    const isBodySlotItem = (s: RigSlotId) => {
      const customDef = customSlotMap.get(s);
      return customDef ? customDef.axisGroup === 'body' : s in BODY_SLOT_META;
    };
    const scopedBodyTargets = hasMulti ? selectedSlots.filter((s) => isBodySlotItem(s)) : undefined;
    const scopedHeadTargets = hasMulti ? selectedSlots.filter((s) => !isBodySlotItem(s)) : undefined;

    const isBodyAxis = axis === 'body' || axis === 'bodyPitch';
    if (
      hasMulti &&
      !isBodyAxis &&
      scopedHeadTargets &&
      scopedHeadTargets.length === 0
    ) {
      setAutoRigNotice('La selección actual no pertenece a este eje (cabeza vs. cuerpo).');
      return;
    }
    if (
      hasMulti &&
      isBodyAxis &&
      (!scopedBodyTargets || scopedBodyTargets.length === 0) &&
      (!scopedHeadTargets || scopedHeadTargets.length === 0)
    ) {
      setAutoRigNotice('La selección actual no contiene capas calibrables.');
      return;
    }

    const appliedSlots = new Set<string>();
    const skippedSlots = new Set<string>();
    const clampedSlots = new Set<string>();
    const extremesToFill: Array<'minus1' | 'plus1'> = ['minus1', 'plus1'];

    const collectDiffStats = (
      beforeMap: Record<string, LayerKeyTransform>,
      suggestedMap: Record<string, LayerKeyTransform>,
      nextMap: Record<string, LayerKeyTransform>,
      targetList?: RigSlotId[]
    ) => {
      const targetSet =
        targetList && targetList.length > 0 ? new Set<string>(targetList) : null;
      for (const key of Object.keys(suggestedMap)) {
        if (targetSet && !targetSet.has(key)) continue;
        if (beforeMap[key]?.editedManually) {
          skippedSlots.add(key);
        } else if (nextMap[key]) {
          appliedSlots.add(key);
        }
      }
    };

    commitProfileChange((prev) => {
      let next = { ...prev, updatedAt: new Date().toISOString() };
      if (isBodyAxis) {
        if (!hasMulti || (scopedBodyTargets && scopedBodyTargets.length > 0)) {
          const applySuggested = <T extends { minus1: typeof next.bodyPose.minus1; zero?: typeof next.bodyPose.zero; plus1: typeof next.bodyPose.plus1 }>(curBk: T): T => {
            const updatedBk = { ...curBk };
            for (const ex of extremesToFill) {
              const suggested =
                axis === 'bodyPitch'
                  ? suggestFullBodyPitchPose(bundle, ex, expr.ang)
                  : suggestFullBodyPose(bundle, ex, expr.ang);
              const merged = applyAutoRigWithProtection(curBk[ex], suggested, scopedBodyTargets);
              collectDiffStats(curBk[ex], suggested, merged.next, scopedBodyTargets);
              updatedBk[ex] = merged.next;
            }
            if (axis === 'body') {
              const curBodyBk = updatedBk as unknown as RigPoseProfile['bodyPose'];
              return {
                ...updatedBk,
                bodyNeckAdjust: {
                  minus1: curBodyBk.bodyNeckAdjust?.minus1 ?? suggestBodyYawNeckAdjust(bundle, 'minus1', expr.ang),
                  plus1: curBodyBk.bodyNeckAdjust?.plus1 ?? suggestBodyYawNeckAdjust(bundle, 'plus1', expr.ang),
                },
              } as unknown as T;
            }
            return updatedBk;
          };
          next =
            axis === 'bodyPitch'
              ? updateBodyPitchForCurrentView(next, applySuggested)
              : updateBodyPoseForCurrentView(next, applySuggested);
        }
        // When selecting the full Body group (including Neck / NeckShadow), auto-rig Neck on matching head axis too
        if (hasMulti && scopedHeadTargets && scopedHeadTargets.length > 0) {
          const linkedHeadAxis = axis === 'bodyPitch' ? 'pitch' : 'yaw';
          const mapKey = getProfileMapKey(expr.ang, linkedHeadAxis);
          const curMap = next[mapKey] || {
            minus1: neutralHeadMap(),
            zero: neutralHeadMap(),
            plus1: neutralHeadMap(),
          };
          const updatedMap = { ...curMap };
          for (const ex of extremesToFill) {
            const validated = suggestFullHeadPoseWithValidation(
              bundle,
              expr.ang,
              linkedHeadAxis,
              ex,
              curMap[ex]
            );
            validated.clampedSlots.forEach((s) => clampedSlots.add(s));
            const merged = applyAutoRigWithProtection(curMap[ex], validated.pose, scopedHeadTargets);
            collectDiffStats(curMap[ex], validated.pose, merged.next, scopedHeadTargets);
            updatedMap[ex] = merged.next;
          }
          next[mapKey] = updatedMap;
        }
        return next;
      }

      const mapKey = getProfileMapKey(expr.ang, axis);
      const curMap = prev[mapKey] || {
        minus1: neutralHeadMap(),
        zero: neutralHeadMap(),
        plus1: neutralHeadMap(),
      };
      const updatedMap = { ...curMap };
      for (const ex of extremesToFill) {
        const validated = suggestFullHeadPoseWithValidation(
          bundle,
          expr.ang,
          axis,
          ex,
          curMap[ex]
        );
        validated.clampedSlots.forEach((s) => clampedSlots.add(s));
        const merged = applyAutoRigWithProtection(curMap[ex], validated.pose, scopedHeadTargets);
        collectDiffStats(curMap[ex], validated.pose, merged.next, scopedHeadTargets);
        updatedMap[ex] = merged.next;
      }
      next[mapKey] = updatedMap;
      return next;
    });

    const appliedCount = appliedSlots.size;
    const skippedCount = skippedSlots.size;
    const clampedCount = clampedSlots.size;
    const viewLabel = HEAD_ANGLE_LABELS[expr.ang];
    const zeroHint = extreme === 'zero' ? ' (cambia a −1 o +1 para verlo)' : '';
    const clampHint =
      clampedCount > 0
        ? ` ${clampedCount} capa(s) limitada(s) automáticamente para respetar pose 0.`
        : '';

    if (skippedCount > 0) {
      setAutoRigNotice(
        `Auto-rig −1 y +1 aplicado a ${appliedCount} capa(s) en ${viewLabel}. Se conservaron ${skippedCount} editada(s) manualmente.${clampHint}${zeroHint}`
      );
    } else if (hasMulti) {
      setAutoRigNotice(
        `Auto-rig −1 y +1 aplicado a la selección (${appliedCount} capa(s)) en ${viewLabel}.${clampHint}${zeroHint}`
      );
    } else {
      setAutoRigNotice(`Auto-rig −1 y +1 aplicado en ${viewLabel}.${clampHint}${zeroHint}`);
    }
  };

  const handleResetSlot = (axis: PoseAxis, extreme: KeyExtreme, slot: RigSlotId) => {
    const activePairSync =
      activeFrontBackPair && activeFrontBackPair.frontSlot === slot
        ? activeFrontBackPair
        : null;
    const resetTarget = (targetSlot: RigSlotId) => {
      const cDef = customSlotMap.get(targetSlot);
      handleUpdateTransform(
        axis,
        extreme,
        targetSlot,
        { ...k(0, 0, 1, 1, 0, cDef?.defaultPivot9 || 'middle-center'), editedManually: false },
        false,
        false
      );
    };
    resetTarget(slot);
    if (activePairSync) {
      for (const cid of [activePairSync.backSlot, ...activePairSync.middleSlots]) {
        resetTarget(cid);
      }
    }
    setAutoRigNotice(null);
  };

  const handleResetSlots = (
    axis: PoseAxis,
    extreme: KeyExtreme,
    rawSlots: RigSlotId[]
  ) => {
    if (rawSlots.length === 0) return;
    const availableSet = new Set<string>([
      ...(bundle?.capabilities.availableHeadSlots || []),
      ...(bundle?.capabilities.availableBodySlots || []),
      ...(bundle?.rigDefinition?.customSlots || []).map((c) => c.id),
    ]);
    const expanded = expandMirrorSlots(rawSlots, availableSet);
    const allSlotsSet = new Set<RigSlotId>(expanded);
    if (activeFrontBackPair) {
      for (const s of rawSlots) {
        if (activeFrontBackPair.frontSlot === s) {
          allSlotsSet.add(activeFrontBackPair.backSlot);
          for (const mid of activeFrontBackPair.middleSlots) {
            allSlotsSet.add(mid);
          }
        }
      }
    }
    const allSlots = Array.from(allSlotsSet);
    const customSlotsList = allSlots.filter((s) => customSlotMap.has(s));
    const standardSlotsList = allSlots.filter((s) => !customSlotMap.has(s));

    commitProfileChange((prev) => {
      let next = { ...prev, updatedAt: new Date().toISOString() };

      if (axis === 'body' || axis === 'bodyPitch') {
        const standardBodySlots = standardSlotsList.filter((s) => s in BODY_SLOT_META);
        if (standardBodySlots.length > 0) {
          const applyStandardBodyReset = <
            T extends {
              minus1: typeof prev.bodyPose.minus1;
              zero?: typeof prev.bodyPose.zero;
              plus1: typeof prev.bodyPose.plus1;
            },
          >(
            curBk: T
          ): T => ({
            ...curBk,
            [extreme]: resetSlotsInKeymap(
              curBk[extreme] || neutralBodyMap(),
              standardBodySlots
            ) as T['plus1'],
          });
          next =
            axis === 'bodyPitch'
              ? updateBodyPitchForCurrentView(next, applyStandardBodyReset)
              : updateBodyPoseForCurrentView(next, applyStandardBodyReset);
        }
        if (customSlotsList.length > 0) {
          const updaterFn =
            axis === 'bodyPitch'
              ? updateCustomBodyPitchForCurrentView
              : updateCustomBodyPoseForCurrentView;
          next = updaterFn(next, (curCustom) => ({
            ...curCustom,
            [extreme]: resetSlotsInKeymap(
              curCustom[extreme] || {},
              customSlotsList,
              (slot) => ({
                ...NEUTRAL_TRANSFORM,
                pivot9: customSlotMap.get(slot)?.defaultPivot9 || 'middle-center',
              })
            ) as Record<string, LayerKeyTransform>,
          }));
        }
        return next;
      }

      const mapKey = getProfileMapKey(expr.ang, axis);
      const curMap = next[mapKey] || {
        minus1: neutralHeadMap(),
        zero: neutralHeadMap(),
        plus1: neutralHeadMap(),
      };
      const curCustom = curMap.custom || {};
      const standardHeadSlots = standardSlotsList.filter((s) => !(s in BODY_SLOT_META));
      const nextExtStandard =
        standardHeadSlots.length > 0
          ? (resetSlotsInKeymap(
              curMap[extreme] || neutralHeadMap(),
              standardHeadSlots
            ) as typeof curMap.plus1)
          : curMap[extreme];
      const nextExtCustom =
        customSlotsList.length > 0
          ? (resetSlotsInKeymap(
              curCustom[extreme] || {},
              customSlotsList,
              (slot) => ({
                ...NEUTRAL_TRANSFORM,
                pivot9: customSlotMap.get(slot)?.defaultPivot9 || 'middle-center',
              })
            ) as Record<string, LayerKeyTransform>)
          : curCustom[extreme];

      next[mapKey] = {
        ...curMap,
        [extreme]: nextExtStandard,
        ...(customSlotsList.length > 0
          ? {
              custom: {
                ...curCustom,
                [extreme]: nextExtCustom,
              },
            }
          : {}),
      };
      return next;
    });
    setAutoRigNotice(null);
  };

  const handleUpdateBodyYawNeck = (
    extreme: 'minus1' | 'plus1',
    patch: Partial<CervicalBodyYawAdjust>
  ) => {
    const targetVal = extreme === 'plus1' ? 1 : -1;
    setTurntablePlaying(false);
    updateExpr(buildUnifiedAxisPreviewPatch('yaw', targetVal, previewScope, isolateAxisPreview));
    const coalesceKey = `${expr.ang}:bodyYaw:neck:${extreme}`;
    commitProfileChange(
      (prev) => updateBodyYawNeckAdjustInProfile(prev, expr.ang, extreme, patch),
      coalesceKey
    );
  };

  const handleApplyStudioGroupDelta = (
    group: StudioGroupDescriptor,
    delta: GroupAxisDeltaInput
  ) => {
    const val = editExtreme === 'plus1' ? 1 : editExtreme === 'minus1' ? -1 : 0;
    setTurntablePlaying(false);
    updateExpr(buildUnifiedAxisPreviewPatch(studioAxis, val, previewScope, isolateAxisPreview));
    const coalesceKey = `${expr.ang}:group:${studioAxis}:${editExtreme}:${group.id}`;
    commitProfileChange(
      (prev) =>
        applyGroupDeltaToProfile(
          prev,
          group,
          expr.ang,
          studioAxis,
          editExtreme,
          delta,
          bundle?.capabilities
        ),
      coalesceKey
    );
  };

  const handleMirrorStudioGroup = (
    group: StudioGroupDescriptor,
    fromExtreme: KeyExtreme
  ) => {
    commitProfileChange((prev) =>
      mirrorStudioGroupInProfile(
        prev,
        group,
        expr.ang,
        studioAxis,
        fromExtreme,
        bundle?.capabilities
      )
    );
  };

  const handleResetStudioGroup = (group: StudioGroupDescriptor) => {
    commitProfileChange((prev) =>
      resetStudioGroupInProfile(
        prev,
        group,
        expr.ang,
        studioAxis,
        editExtreme,
        bundle?.capabilities
      )
    );
    setAutoRigNotice(null);
  };

  const handleSuggestUnifiedPose = (extreme: KeyExtreme) => {
    if (!bundle) return;
    if (extreme !== 'zero') {
      handleStudioExtremeChange(extreme);
    }

    const headAxis: 'yaw' | 'pitch' = studioAxis;
    const isPitch = studioAxis === 'pitch';
    const includeHead = previewScope === 'both' || previewScope === 'head';
    const includeBody = previewScope === 'both' || previewScope === 'body';

    const appliedSlots = new Set<string>();
    const skippedSlots = new Set<string>();
    const clampedSlots = new Set<string>();
    const extremesToFill: Array<'minus1' | 'plus1'> = ['minus1', 'plus1'];

    const collectDiffStats = (
      beforeMap: Record<string, LayerKeyTransform>,
      suggestedMap: Record<string, LayerKeyTransform>,
      nextMap: Record<string, LayerKeyTransform>
    ) => {
      for (const key of Object.keys(suggestedMap)) {
        if (beforeMap[key]?.editedManually) skippedSlots.add(key);
        else if (nextMap[key]) appliedSlots.add(key);
      }
    };

    commitProfileChange((prev) => {
      let next = { ...prev, updatedAt: new Date().toISOString() };

      if (includeHead) {
        const mapKey = getProfileMapKey(expr.ang, headAxis);
        const curMap = next[mapKey] || {
          minus1: neutralHeadMap(),
          zero: neutralHeadMap(),
          plus1: neutralHeadMap(),
        };
        const updatedMap = { ...curMap };
        for (const ex of extremesToFill) {
          const validated = suggestFullHeadPoseWithValidation(
            bundle,
            expr.ang,
            headAxis,
            ex,
            curMap[ex]
          );
          validated.clampedSlots.forEach((s) => clampedSlots.add(s));
          const merged = applyAutoRigWithProtection(curMap[ex], validated.pose);
          collectDiffStats(curMap[ex], validated.pose, merged.next);
          updatedMap[ex] = merged.next;
        }
        next[mapKey] = updatedMap;
      }

      if (includeBody) {
        const applyBody = <
          T extends {
            minus1: typeof next.bodyPose.minus1;
            zero?: typeof next.bodyPose.zero;
            plus1: typeof next.bodyPose.plus1;
          },
        >(
          curBk: T
        ): T => {
          const updatedBk = { ...curBk };
          for (const ex of extremesToFill) {
            const suggested = isPitch
              ? suggestFullBodyPitchPose(bundle, ex, expr.ang)
              : suggestFullBodyPose(bundle, ex, expr.ang);
            const merged = applyAutoRigWithProtection(curBk[ex], suggested);
            collectDiffStats(curBk[ex], suggested, merged.next);
            updatedBk[ex] = merged.next;
          }
          if (!isPitch) {
            const curBodyBk = updatedBk as unknown as RigPoseProfile['bodyPose'];
            return {
              ...updatedBk,
              bodyNeckAdjust: {
                minus1: curBodyBk.bodyNeckAdjust?.minus1 ?? suggestBodyYawNeckAdjust(bundle, 'minus1', expr.ang),
                plus1: curBodyBk.bodyNeckAdjust?.plus1 ?? suggestBodyYawNeckAdjust(bundle, 'plus1', expr.ang),
              },
            } as unknown as T;
          }
          return updatedBk;
        };
        next = isPitch
          ? updateBodyPitchForCurrentView(next, applyBody)
          : updateBodyPoseForCurrentView(next, applyBody);
      }

      return next;
    });

    const viewLabel = HEAD_ANGLE_LABELS[expr.ang];
    const axisLabel = studioAxis === 'yaw' ? 'Yaw' : 'Pitch';
    const scopeLabel =
      previewScope === 'both'
        ? 'Cabeza + Cuerpo'
        : previewScope === 'head'
          ? 'Cabeza'
          : 'Cuerpo';
    const clampHint =
      clampedSlots.size > 0
        ? ` ${clampedSlots.size} capa(s) limitada(s) para respetar pose 0.`
        : '';
    if (skippedSlots.size > 0) {
      setAutoRigNotice(
        `Auto-rig ${axisLabel} (${scopeLabel}) aplicado en ${viewLabel} (${appliedSlots.size} capas; ${skippedSlots.size} manuales conservadas).${clampHint}`
      );
    } else {
      setAutoRigNotice(
        `Auto-rig ${axisLabel} (${scopeLabel}) aplicado en ${viewLabel} (${appliedSlots.size} capas).${clampHint}`
      );
    }
  };

  const handleUpdateBodyPitchCervical = (
    extreme: 'minus1' | 'plus1',
    patch: Partial<CervicalBodyPitchAdjust>
  ) => {
    const targetVal = extreme === 'plus1' ? 1 : -1;
    setTurntablePlaying(false);
    updateExpr(buildUnifiedAxisPreviewPatch('pitch', targetVal, previewScope, isolateAxisPreview));
    const coalesceKey = `${expr.ang}:bodyPitch:cervical:${extreme}`;
    commitProfileChange((prev) => {
      const next = { ...prev, updatedAt: new Date().toISOString() };
      return updateBodyPitchForCurrentView(next, (curBk) => {
        const curExt = curBk.cervicalAdjust?.[extreme] || {};
        return {
          ...curBk,
          cervicalAdjust: {
            ...(curBk.cervicalAdjust || {}),
            [extreme]: {
              ...curExt,
              ...patch,
            },
          },
        };
      });
    }, coalesceKey);
  };

  const handleUpdateBodyPitchForearmOverlap = (
    extreme: 'minus1' | 'plus1',
    side: 'right' | 'left' | 'both',
    overlapPx: number
  ) => {
    const targetVal = extreme === 'plus1' ? 1 : -1;
    setTurntablePlaying(false);
    updateExpr(buildUnifiedAxisPreviewPatch('pitch', targetVal, previewScope, isolateAxisPreview));
    const coalesceKey = `${expr.ang}:bodyPitch:forearmOverlap:${extreme}:${side}`;
    commitProfileChange(
      (prev) => updateBodyPitchForearmOverlapInProfile(prev, expr.ang, extreme, side, overlapPx),
      coalesceKey
    );
  };

  const handleNudgeLayerZ = (slot: RigSlotId, delta: number) => {
    if (!bundle) return;
    commitProfileChange((prev) => {
      const targetEntryId = customSlotMap.has(slot) ? makeCustomEntryId(slot) : slot;
      const curOrder = resolveGlobalZStackOrder(bundle, prev, expr.ang).map((e) => e.id);
      const idx = curOrder.indexOf(targetEntryId);
      if (idx !== -1) {
        const nextIdx = Math.max(0, Math.min(curOrder.length - 1, idx + delta));
        if (nextIdx === idx) return prev;
        const nextOrder = [...curOrder];
        const [moved] = nextOrder.splice(idx, 1);
        nextOrder.splice(nextIdx, 0, moved);
        return {
          ...prev,
          updatedAt: new Date().toISOString(),
          zStackOrder: {
            ...prev.zStackOrder,
            [expr.ang]: nextOrder,
          },
        };
      }
      // Fallback for multi-pass arm rows when nudged from Grupos mode
      const curAngMap = prev.zOverrides?.[expr.ang] || {};
      const curVal = curAngMap[slot] ?? 0;
      const nextOverrides = {
        ...prev.zOverrides,
        [expr.ang]: {
          ...curAngMap,
          [slot]: curVal + delta,
        },
      };
      const nextStack = { ...(prev.zStackOrder || {}) };
      delete nextStack[expr.ang];
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        zOverrides: nextOverrides,
        zStackOrder: nextStack,
      };
    });
  };

  const handleReorderZStack = (
    draggedId: string,
    targetId: string,
    position: 'above' | 'below'
  ) => {
    if (!bundle) return;
    commitProfileChange((prev) => {
      const currentBottomToTop = resolveGlobalZStackOrder(bundle, prev, expr.ang).map((e) => e.id);
      const nextOrder = reorderZStackVisual(currentBottomToTop, draggedId, targetId, position);
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        zStackOrder: {
          ...prev.zStackOrder,
          [expr.ang]: nextOrder,
        },
      };
    });
  };

  const handleToggleHideEntry = (entry: ZStackEntryInfo) => {
    setHiddenSlots((prev) => {
      const next = new Set(prev);
      if (next.has(entry.id)) {
        next.delete(entry.id);
      } else {
        next.add(entry.id);
      }
      return next;
    });
  };

  const handleToggleHideSlot = (slotId: RigSlotId) => {
    setHiddenSlots((prev) => {
      const next = new Set(prev);
      if (next.has(slotId)) {
        next.delete(slotId);
      } else {
        next.add(slotId);
      }
      return next;
    });
  };

  const handleShowAllLayers = () => {
    setHiddenSlots(new Set());
  };

  const handleResetZOverrides = () => {
    commitProfileChange((prev) => {
      const nextOverrides = { ...(prev.zOverrides || {}) };
      delete nextOverrides[expr.ang];
      const nextStack = { ...(prev.zStackOrder || {}) };
      delete nextStack[expr.ang];
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        zOverrides: nextOverrides,
        zStackOrder: nextStack,
      };
    });
  };

  const availableAngles = useMemo<HeadAngle[]>(() => {
    if (!bundle) return ['fr'];
    const caps = bundle.capabilities;
    const list: HeadAngle[] = [];
    if (caps.hasFront) list.push('fr');
    if (caps.hasQ3) list.push('q3');
    if (caps.hasProfile) list.push('profile');
    if (caps.hasBack34) list.push('back34');
    if (caps.hasBack0) list.push('back0');
    return list.length > 0 ? list : ['fr'];
  }, [bundle]);

  const effectiveHeadStackTopFirst = useMemo(() => {
    if (!bundle) return [];
    return [...getEffectiveHeadZOrder(bundle, profile, expr.ang)].reverse();
  }, [bundle, profile, expr.ang]);

  const globalZStackTopFirst = useMemo(() => {
    if (!bundle) return [];
    return [...resolveGlobalZStackOrder(bundle, profile, expr.ang)].reverse();
  }, [bundle, profile, expr.ang]);

  const hasZOverridesForAng = useMemo(
    () =>
      (Array.isArray(profile.zStackOrder?.[expr.ang]) &&
        profile.zStackOrder![expr.ang]!.length > 0) ||
      Object.values(profile.zOverrides?.[expr.ang] || {}).some((v) => v !== undefined && v !== 0),
    [profile.zOverrides, profile.zStackOrder, expr.ang]
  );

  const handleRandomizeExpr = () => {
    const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const caps = bundle?.capabilities;
    const eyes = caps?.eyeStates.length ? caps.eyeStates : RIG_CONSTANTS.eyes;
    const brows = caps?.browStates || [];
    const rests = caps?.restingMouths || [];
    const letters = caps?.mouthLetters.length ? caps.mouthLetters : RIG_CONSTANTS.letters;
    const charts = caps?.mouthCharts || [];
    const isLegacy = bundle?.rigDefinition.rigMode === 'aren_legacy';
    const armsR =
      caps && caps.armPosesRight.length > 0
        ? caps.armPosesRight.map((a) => a.id)
        : isLegacy
          ? ['B.rest', 'B.palm', 'B.point', 'F.rest', 'F.palm', 'F.waist']
          : [];
    const armsL =
      caps && caps.armPosesLeft.length > 0
        ? caps.armPosesLeft.map((a) => a.id)
        : isLegacy
          ? ['B.rest', 'B.palm', 'B.point', 'F.rest', 'F.palm', 'F.waist']
          : [];
    const useRest = rests.length > 0 && (charts.length === 0 || Math.random() < 0.5);
    updateExpr({
      eyeR: pick(eyes),
      eyeL: pick(eyes),
      ...(brows.length > 0 ? { browR: pick(brows), browL: pick(brows) } : {}),
      browRy: Math.round(Math.random() * 14 - 7),
      browLy: Math.round(Math.random() * 14 - 7),
      browRr: Math.round(Math.random() * 24 - 12),
      browLr: Math.round(Math.random() * 24 - 12),
      gx: Math.round(Math.random() * 10 - 5),
      gy: Math.round(Math.random() * 6 - 3),
      tears: pick(['none', 'none', 'none', 'small', 'big']),
      ...(armsR.length > 0 ? { armR: pick(armsR) } : {}),
      ...(armsL.length > 0 ? { armL: pick(armsL) } : {}),
      mouthMode: useRest ? 'rest' : charts.length > 0 ? pick(charts) : 'rest',
      ...(rests.length > 0 ? { rest: pick(rests) } : {}),
      letter: pick(letters),
    });
  };

  // Current active layer summary for outliner & stage bar
  const activeSlotInfo = useMemo(() => {
    const customDef = customSlotMap.get(selectedSlot);
    const effectiveBodyPitch = resolveEffectiveBodyPitch(expr);
    if (customDef) {
      const meta = getSlotMeta(selectedSlot, bundle?.capabilities.customSlots, expr.ang);
      if (customDef.axisGroup === 'body') {
        const bodyKeys = getBodyPoseKeys(profile, expr.ang);
        const bodyPitchKeys = getBodyPitchKeys(profile, expr.ang);
        const ev = evaluateCustomBodySlotAxes(
          selectedSlot,
          expr.bodyTurn,
          effectiveBodyPitch,
          bodyKeys.custom,
          bodyPitchKeys.custom,
          customDef.defaultPivot9
        );
        return { label: meta.label, ...ev.combined };
      }
      const yawKeys = getHeadAxisKeys(profile, expr.ang, 'yaw');
      const pitchKeys = getHeadAxisKeys(profile, expr.ang, 'pitch');
      const ev = evaluateCustomHeadSlot(
        selectedSlot,
        expr.yaw,
        expr.pitch,
        yawKeys.custom,
        pitchKeys.custom,
        customDef.defaultPivot9
      );
      return { label: meta.label, ...ev };
    }

    if (selectedSlot in BODY_SLOT_META) {
      const bodyKeys = getBodyPoseKeys(profile, expr.ang);
      const bodyPitchKeys = getBodyPitchKeys(profile, expr.ang);
      const ev = evaluateBodySlotAxes(
        selectedSlot as BodySlotId,
        expr.bodyTurn,
        effectiveBodyPitch,
        bodyKeys,
        bodyPitchKeys
      );
      return {
        label: BODY_SLOT_META[selectedSlot as BodySlotId].label,
        ...ev.combined,
      };
    }
    const yawKeys = getHeadAxisKeys(profile, expr.ang, 'yaw');
    const pitchKeys = getHeadAxisKeys(profile, expr.ang, 'pitch');
    const ev = evaluateHeadSlot(
      selectedSlot as HeadSlotId,
      expr.yaw,
      expr.pitch,
      yawKeys,
      pitchKeys
    );
    return {
      label: getSlotMeta(selectedSlot, bundle?.capabilities.customSlots, expr.ang).label,
      ...ev,
    };
  }, [
    selectedSlot,
    customSlotMap,
    bundle?.capabilities.customSlots,
    expr.ang,
    expr.yaw,
    expr.pitch,
    expr.bodyTurn,
    expr.bodyPitch,
    expr.bodyPitchFollowHead,
    profile,
  ]);

  const applyViewOverrideAndRebuild = useCallback(
    (nextBundle: RigAssetBundle) => {
      setBundle(nextBundle);
      setExpr((prev) => clampExpressionForBundle(prev, nextBundle));
      if (activeCharacterId && nextBundle.rigDefinition.id === activeCharacterId) {
        saveCustomCharacter(
          activeCharacterId,
          nextBundle.rigDefinition.name,
          nextBundle,
          profile
        ).then(() => {
          setCharacterList(loadCharacterIndex());
        });
      }
    },
    [activeCharacterId, profile]
  );

  const handleUpdateParentRule = useCallback(
    (
      slotId: RigSlotId,
      rule: SlotParentRule | null,
      scope: 'global' | 'view' = 'global'
    ) => {
      if (!bundle) return;
      const nextDef: RigDefinition = { ...bundle.rigDefinition };

      const targetSlotIds: RigSlotId[] =
        slotId === 'neckBody' &&
        selectedSlots.includes('neckBody') &&
        selectedSlots.includes('shirtBack')
          ? ['neckBody', 'shirtBack']
          : [slotId];

      if (scope === 'view') {
        const nextByView = { ...(nextDef.parentHierarchyByView || {}) };
        const viewMap = { ...(nextByView[expr.ang] || {}) };
        for (const tid of targetSlotIds) {
          if (rule === null) {
            delete viewMap[tid];
          } else {
            viewMap[tid] = rule;
          }
        }
        if (Object.keys(viewMap).length === 0) {
          delete nextByView[expr.ang];
        } else {
          nextByView[expr.ang] = viewMap;
        }
        nextDef.parentHierarchyByView = nextByView;
      } else {
        const nextHierarchy = { ...(nextDef.parentHierarchy || {}) };
        for (const tid of targetSlotIds) {
          if (rule === null) {
            delete nextHierarchy[tid];
          } else {
            nextHierarchy[tid] = rule;
          }
        }
        nextDef.parentHierarchy = nextHierarchy;

        if (nextDef.customSlots.some((cs) => cs.id === slotId)) {
          nextDef.customSlots = nextDef.customSlots.map((cs) => {
            if (cs.id !== slotId) return cs;
            const syncedParent = rule
              ? (rule.parentSlotId as CustomSlotParent)
              : cs.parentSlotId;
            return {
              ...cs,
              parentSlotId: syncedParent,
            };
          });
        }
      }

      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: nextDef,
        capabilities: {
          ...bundle.capabilities,
          customSlots: nextDef.customSlots,
        },
      };
      applyViewOverrideAndRebuild(nextBundle);
    },
    [bundle, expr.ang, selectedSlots, applyViewOverrideAndRebuild]
  );

  const handleUpdateHierarchyMode = useCallback(
    (mode: HierarchyCompensationMode) => {
      if (!bundle) return;
      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: {
          ...bundle.rigDefinition,
          hierarchyCompensation: mode,
        },
      };
      applyViewOverrideAndRebuild(nextBundle);
    },
    [bundle, applyViewOverrideAndRebuild]
  );

  const handleUpdateClipToHeadBase = useCallback(
    (slotId: 'faceHair' | 'mole', enabled: boolean) => {
      if (!bundle) return;
      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: {
          ...bundle.rigDefinition,
          clipToHeadBase: {
            ...(bundle.rigDefinition.clipToHeadBase || {}),
            [slotId]: enabled,
          },
        },
      };
      applyViewOverrideAndRebuild(nextBundle);
    },
    [bundle, applyViewOverrideAndRebuild]
  );


  const handleUpdateArmIntent = useCallback(
    (
      side: 'Right' | 'Left',
      poseId: string,
      intent: 'rest' | 'palm' | 'point' | 'waist' | undefined,
      label?: string
    ) => {
      if (!bundle) return;
      const key = `${side}:${poseId}`;
      const nextIntents = { ...(bundle.rigDefinition.armPoseIntents || {}) };
      if (!intent && !label?.trim()) {
        delete nextIntents[key];
      } else {
        nextIntents[key] = {
          ...(intent ? { intent } : {}),
          ...(label !== undefined && label.trim() ? { label: label.trim() } : {}),
        };
      }
      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: {
          ...bundle.rigDefinition,
          armPoseIntents: nextIntents,
        },
      };
      applyViewOverrideAndRebuild(nextBundle);
    },
    [bundle, applyViewOverrideAndRebuild]
  );

  const handleUpdateVariantAiNote = useCallback(
    (category: VariantNoteCategory, variantId: string, note: string) => {
      if (!bundle) return;
      const trimmed = note.trim();
      const prevNotes = bundle.rigDefinition.variantAiNotes || {};
      const nextBucket = { ...(prevNotes[category] || {}) };
      if (!trimmed) {
        delete nextBucket[variantId];
      } else {
        nextBucket[variantId] = trimmed;
      }
      const nextNotes = { ...prevNotes };
      if (Object.keys(nextBucket).length === 0) {
        delete nextNotes[category];
      } else {
        nextNotes[category] = nextBucket;
      }
      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: {
          ...bundle.rigDefinition,
          variantAiNotes: Object.keys(nextNotes).length > 0 ? nextNotes : undefined,
        },
      };
      applyViewOverrideAndRebuild(nextBundle);
    },
    [bundle, applyViewOverrideAndRebuild]
  );

  const handleUpdateArmConfig = useCallback(
    (armRigConfig: ArmRigConfig) => {
      if (!bundle) return;
      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: {
          ...bundle.rigDefinition,
          armRigConfig,
        },
      };
      applyViewOverrideAndRebuild(nextBundle);
    },
    [bundle, applyViewOverrideAndRebuild]
  );

  const handleUpdateBridgePoses = useCallback(
    (bridgePoses: Record<string, BridgePoseConfig>) => {
      if (!bundle) return;
      const cleaned: Record<string, BridgePoseConfig> = {};
      for (const [key, cfg] of Object.entries(bridgePoses)) {
        if (cfg && cfg.mode !== 'auto') {
          cleaned[key] = cfg;
        }
      }
      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: {
          ...bundle.rigDefinition,
          bridgePoses: Object.keys(cleaned).length > 0 ? cleaned : undefined,
        },
      };
      applyViewOverrideAndRebuild(nextBundle);
    },
    [bundle, applyViewOverrideAndRebuild]
  );

  const handleUpdateTurnCalibrationProfile = useCallback(
    (turnCalibrationProfile: TurnCalibrationProfile | undefined) => {
      if (!bundle) return;
      const sanitized = turnCalibrationProfile
        ? sanitizeTurnCalibrationProfile(turnCalibrationProfile)
        : undefined;
      const nextProfile =
        sanitized && !isDefaultTurnCalibrationProfile(sanitized) ? sanitized : undefined;
      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: {
          ...bundle.rigDefinition,
          turnCalibrationProfile: nextProfile,
        },
      };
      applyViewOverrideAndRebuild(nextBundle);
    },
    [bundle, applyViewOverrideAndRebuild]
  );

  const handleSaveBodyPose = useCallback(
    (pose: BodyPosePreset) => {
      if (!bundle) return;
      const existing = bundle.rigDefinition.bodyPoses || [];
      const nextPoses = existing.some((p) => p.id === pose.id)
        ? existing.map((p) => (p.id === pose.id ? pose : p))
        : [...existing, pose];
      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: {
          ...bundle.rigDefinition,
          bodyPoses: nextPoses,
        },
      };
      applyViewOverrideAndRebuild(nextBundle);
    },
    [bundle, applyViewOverrideAndRebuild]
  );

  const handleDeleteBodyPose = useCallback(
    (poseId: string) => {
      if (!bundle) return;
      const existing = bundle.rigDefinition.bodyPoses || [];
      const nextPoses = existing.filter((p) => p.id !== poseId);
      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: {
          ...bundle.rigDefinition,
          bodyPoses: nextPoses,
        },
      };
      applyViewOverrideAndRebuild(nextBundle);
    },
    [bundle, applyViewOverrideAndRebuild]
  );

  const effectiveParentRules = useMemo(
    () =>
      bundle
        ? resolveEffectiveParentMap(
            bundle.rigDefinition,
            expr.ang,
            bundle.capabilities.customSlots
          )
        : {},
    [bundle, expr.ang]
  );

  const selectedOutlinerMapping = useMemo(() => {
    if (!bundle) return null;
    const isCustom = customSlotMap.has(selectedSlot);
    const customDef = customSlotMap.get(selectedSlot);
    const isBody = isCustom ? customDef?.axisGroup === 'body' : selectedSlot in BODY_SLOT_META;
    const mapping = resolveOutlinerSlotMapping(selectedSlot, bundle, expr, isCustom, armEditTarget);
    const node = bundle.nodes[mapping.activeNodeKey] || null;
    const override = bundle.rigDefinition.viewOverrides?.[expr.ang]?.[mapping.overrideKey];
    const edited = hasSlotStudioEdits(selectedSlot, expr.ang, profile, isBody, isCustom);
    return {
      ...mapping,
      node,
      override,
      edited,
      isBody,
      isCustom,
    };
  }, [bundle, selectedSlot, customSlotMap, expr, profile, armEditTarget]);

  const handleReplaceSelectedLayerPng = useCallback(
    async (file: File) => {
      if (!bundle || !selectedOutlinerMapping) return;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Archivo de imagen inválido.'));
        el.src = dataUrl;
      });

      const { overrideKey, node } = selectedOutlinerMapping;
      const isFullCanvas =
        img.naturalWidth === bundle.canvasWidth && img.naturalHeight === bundle.canvasHeight;
      const anchorX = isFullCanvas
        ? 0
        : node
          ? Math.round(node.x + (node.w - img.naturalWidth) * 0.5)
          : Math.round((bundle.canvasWidth - img.naturalWidth) * 0.5);
      const anchorY = isFullCanvas
        ? 0
        : node
          ? Math.round(node.y + (node.h - img.naturalHeight) * 0.5)
          : Math.round((bundle.canvasHeight - img.naturalHeight) * 0.35);

      const swapKey = `CustomSwap/${expr.ang}/${overrideKey}/${Date.now()}`;
      const centerOff = bundle.rigDefinition.viewAnchors.centerOffsetX || 0;
      const nextRawLayers = {
        ...bundle.rawLayers,
        [swapKey]: {
          path: swapKey,
          name: file.name.replace(/\.[^.]+$/, ''),
          x: anchorX - centerOff,
          y: anchorY,
          w: img.naturalWidth,
          h: img.naturalHeight,
          zIndex: node?.zIndex ?? 0,
        },
      };
      const nextRawImages = {
        ...bundle.rawImages,
        [swapKey]: img,
      };
      const nextDef = {
        ...bundle.rigDefinition,
        viewOverrides: {
          ...(bundle.rigDefinition.viewOverrides || {}),
          [expr.ang]: {
            ...(bundle.rigDefinition.viewOverrides?.[expr.ang] || {}),
            [overrideKey]: {
              sourceRawPath: swapKey,
              isPngSwap: true,
            },
          },
        },
      };
      const updatedBundle: RigAssetBundle = {
        ...bundle,
        rawLayers: nextRawLayers,
        rawImages: nextRawImages,
      };
      const rebuilt = rebuildBundleWithDefinition(updatedBundle, bundle.slotMap, nextDef);
      applyViewOverrideAndRebuild(rebuilt);
    },
    [bundle, selectedOutlinerMapping, expr.ang, applyViewOverrideAndRebuild]
  );

  const handleShareSelectedLayerFromRaw = useCallback(
    (sourceRawPath: string) => {
      if (!bundle || !selectedOutlinerMapping || !sourceRawPath) return;
      const { overrideKey } = selectedOutlinerMapping;
      const parsed = parseLayerNomenclature(sourceRawPath);
      const nextDef = {
        ...bundle.rigDefinition,
        viewOverrides: {
          ...(bundle.rigDefinition.viewOverrides || {}),
          [expr.ang]: {
            ...(bundle.rigDefinition.viewOverrides?.[expr.ang] || {}),
            [overrideKey]: {
              sourceRawPath,
              sharedFromView: parsed.view,
              isPngSwap: false,
            },
          },
        },
      };
      const rebuilt = rebuildBundleWithDefinition(bundle, bundle.slotMap, nextDef);
      applyViewOverrideAndRebuild(rebuilt);
    },
    [bundle, selectedOutlinerMapping, expr.ang, applyViewOverrideAndRebuild]
  );

  const handleRestoreSelectedLayerOrigin = useCallback(() => {
    if (!bundle || !selectedOutlinerMapping) return;
    const { overrideKey } = selectedOutlinerMapping;
    const curAngOv = { ...(bundle.rigDefinition.viewOverrides?.[expr.ang] || {}) };
    delete curAngOv[overrideKey];
    const nextOverrides = { ...(bundle.rigDefinition.viewOverrides || {}) };
    if (Object.keys(curAngOv).length > 0) {
      nextOverrides[expr.ang] = curAngOv;
    } else {
      delete nextOverrides[expr.ang];
    }
    const rebuilt = rebuildBundleWithDefinition(bundle, bundle.slotMap, {
      ...bundle.rigDefinition,
      viewOverrides: nextOverrides,
    });
    applyViewOverrideAndRebuild(rebuilt);
  }, [bundle, selectedOutlinerMapping, expr.ang, applyViewOverrideAndRebuild]);

  const handleCreatePsdArmCombination = useCallback(
    ({
      context,
      label,
      forearmPath,
      elbowOrder,
    }: {
      context: AddArmCombinationContext;
      label: string;
      forearmPath: string;
      elbowOrder: Exclude<ArmElbowOrder, 'auto'>;
    }) => {
      if (!bundle) return;
      const comboId = `custom_arm:${context.side}:${context.pass}:${Date.now().toString(36)}`;
      const poseRuleKey = getArmPoseRuleKey(context.side, comboId);
      const newCombo: CustomArmCombination = {
        id: comboId,
        side: context.side,
        pass: context.pass,
        label,
        upperArmPath: context.upperArmPath,
        forearmPath,
        isPngCustom: false,
      };
      const cfg = bundle.rigDefinition.armRigConfig || {};
      const nextDef: RigDefinition = {
        ...bundle.rigDefinition,
        customArmCombinations: [
          ...(bundle.rigDefinition.customArmCombinations || []),
          newCombo,
        ],
        armRigConfig: {
          ...cfg,
          forearmLinks: {
            ...(cfg.forearmLinks || {}),
            [poseRuleKey]: {
              upperArmPath: context.upperArmPath,
              elbowOrder,
            },
          },
        },
      };
      const rebuilt = rebuildBundleWithDefinition(bundle, bundle.slotMap, nextDef);
      applyViewOverrideAndRebuild(rebuilt);
      updateExpr(
        context.side === 'Right'
          ? { armR: comboId as ArmPoseCode }
          : { armL: comboId as ArmPoseCode }
      );
      setArmEditTarget('forearm');
      setInspectorTab('poses');
    },
    [bundle, applyViewOverrideAndRebuild, updateExpr]
  );

  const handleCreatePngArmCombination = useCallback(
    async ({
      context,
      label,
      file,
      elbowOrder,
    }: {
      context: AddArmCombinationContext;
      label: string;
      file: File;
      elbowOrder: Exclude<ArmElbowOrder, 'auto'>;
    }) => {
      if (!bundle) return;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Archivo de imagen inválido.'));
        el.src = dataUrl;
      });

      const comboId = `custom_arm:${context.side}:${context.pass}:${Date.now().toString(36)}`;
      const poseRuleKey = getArmPoseRuleKey(context.side, comboId);
      const cleanStem = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
      const forearmPath = `CustomArmPng/${context.side}/${context.pass}/${Date.now()}_${cleanStem}`;
      const upperNode =
        bundle.nodes[context.upperArmPath] ||
        bundle.nodes[`Frt/${context.upperArmPath}`] ||
        bundle.nodes[`Aren/${context.upperArmPath}`];
      const isFullCanvas =
        img.naturalWidth === bundle.canvasWidth && img.naturalHeight === bundle.canvasHeight;
      const anchorX = isFullCanvas
        ? 0
        : upperNode
          ? Math.round(upperNode.x + (upperNode.w - img.naturalWidth) * 0.5)
          : Math.round((bundle.canvasWidth - img.naturalWidth) * 0.5);
      const anchorY = isFullCanvas
        ? 0
        : upperNode
          ? Math.round(upperNode.y + upperNode.h * 0.72)
          : Math.round((bundle.canvasHeight - img.naturalHeight) * 0.45);
      const centerOff = bundle.rigDefinition.viewAnchors.centerOffsetX || 0;

      const updatedBundle: RigAssetBundle = {
        ...bundle,
        rawLayers: {
          ...bundle.rawLayers,
          [forearmPath]: {
            path: forearmPath,
            name: label,
            x: anchorX - centerOff,
            y: anchorY,
            w: img.naturalWidth,
            h: img.naturalHeight,
            zIndex: upperNode?.zIndex ?? 0,
          },
        },
        rawImages: {
          ...bundle.rawImages,
          [forearmPath]: img,
        },
      };

      const newCombo: CustomArmCombination = {
        id: comboId,
        side: context.side,
        pass: context.pass,
        label,
        upperArmPath: context.upperArmPath,
        forearmPath,
        isPngCustom: true,
      };
      const cfg = bundle.rigDefinition.armRigConfig || {};
      const nextDef: RigDefinition = {
        ...bundle.rigDefinition,
        customArmCombinations: [
          ...(bundle.rigDefinition.customArmCombinations || []),
          newCombo,
        ],
        armRigConfig: {
          ...cfg,
          forearmLinks: {
            ...(cfg.forearmLinks || {}),
            [poseRuleKey]: {
              upperArmPath: context.upperArmPath,
              elbowOrder,
            },
          },
        },
      };
      const rebuilt = rebuildBundleWithDefinition(updatedBundle, bundle.slotMap, nextDef);
      applyViewOverrideAndRebuild(rebuilt);
      updateExpr(
        context.side === 'Right'
          ? { armR: comboId as ArmPoseCode }
          : { armL: comboId as ArmPoseCode }
      );
      setArmEditTarget('forearm');
      setInspectorTab('poses');
    },
    [bundle, applyViewOverrideAndRebuild, updateExpr]
  );

  const handleDeleteCustomArmCombination = useCallback(
    (comboId: string, side: 'Right' | 'Left') => {
      if (!bundle) return;
      const nextCombos = (bundle.rigDefinition.customArmCombinations || []).filter(
        (c) => c.id !== comboId
      );
      const nextDef: RigDefinition = {
        ...bundle.rigDefinition,
        customArmCombinations: nextCombos,
      };
      const rebuilt = rebuildBundleWithDefinition(bundle, bundle.slotMap, nextDef);
      applyViewOverrideAndRebuild(rebuilt);
      if (side === 'Right' && expr.armR === comboId) {
        updateExpr({ armR: resolveArmPoseId(rebuilt.capabilities, 'Right', undefined, expr.ang) as ArmPoseCode });
      } else if (side === 'Left' && expr.armL === comboId) {
        updateExpr({ armL: resolveArmPoseId(rebuilt.capabilities, 'Left', undefined, expr.ang) as ArmPoseCode });
      }
    },
    [bundle, applyViewOverrideAndRebuild, expr.armR, expr.armL, expr.ang, updateExpr]
  );

  const applyCanvasElbowPick = (clientX: number, clientY: number) => {
    const cv = stageCanvasRef.current;
    if (!cv || !bundle || (selectedSlot !== 'armRight' && selectedSlot !== 'armLeft')) {
      return false;
    }
    const armSlotId: 'armRight' | 'armLeft' = selectedSlot === 'armLeft' ? 'armLeft' : 'armRight';
    const norm = mapCssPointToForearmElbowNorm(
      cv,
      clientX,
      clientY,
      lastRenderRef.current,
      armSlotId,
      expr.view,
      zoom,
      pan.x,
      pan.y,
      bundle,
      Boolean(expr.flipX)
    );
    if (!norm) return false;
    const armSide: 'Right' | 'Left' = armSlotId === 'armLeft' ? 'Left' : 'Right';
    const poseId = armSide === 'Right' ? expr.armR : expr.armL;
    const poseRuleKey = getArmPoseRuleKey(armSide, poseId);
    const cfg = bundle.rigDefinition.armRigConfig || {};
    const nextTransformsByView = { ...(cfg.forearmTransformsByView || {}) };
    const viewMap = { ...(nextTransformsByView[expr.ang] || {}) };
    viewMap[poseRuleKey] = {
      ...(viewMap[poseRuleKey] || {}),
      elbowPivotNorm: norm,
    };
    nextTransformsByView[expr.ang] = viewMap;
    handleUpdateArmConfig({
      ...cfg,
      forearmTransformsByView: nextTransformsByView,
    });
    return true;
  };

  const readSlotTransform = (slotId: RigSlotId, axis: PoseAxis, extreme: KeyExtreme): LayerKeyTransform => {
    const cDef = customSlotMap.get(slotId);
    if (cDef) {
      if (axis === 'body' || axis === 'bodyPitch') {
        const bk =
          axis === 'bodyPitch'
            ? getBodyPitchKeys(profile, expr.ang)
            : getBodyPoseKeys(profile, expr.ang);
        return bk.custom?.[extreme]?.[slotId] || {
          ...NEUTRAL_TRANSFORM,
          pivot9: cDef.defaultPivot9,
        };
      }
      return getHeadAxisKeys(profile, expr.ang, axis).custom?.[extreme]?.[slotId] || {
        ...NEUTRAL_TRANSFORM,
        pivot9: cDef.defaultPivot9,
      };
    }
    if (axis === 'body' || axis === 'bodyPitch') {
      const bk =
        axis === 'bodyPitch'
          ? getBodyPitchKeys(profile, expr.ang)
          : getBodyPoseKeys(profile, expr.ang);
      return (extreme === 'zero' ? bk.zero?.[slotId as BodySlotId] : bk[extreme]?.[slotId as BodySlotId]) || NEUTRAL_TRANSFORM;
    }
    const hk = getHeadAxisKeys(profile, expr.ang, axis);
    return (extreme === 'zero' ? hk.zero?.[slotId as HeadSlotId] : hk[extreme]?.[slotId as HeadSlotId]) || NEUTRAL_TRANSFORM;
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 1 || e.shiftKey || e.altKey) {
      panDragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
      return;
    }
    if (sceneGestureSession) return;
    if (pickingElbowPivot && e.button === 0) {
      elbowDragRef.current = applyCanvasElbowPick(e.clientX, e.clientY);
      return;
    }
    const cv = stageCanvasRef.current;
    if (!cv) return;
    const hit = findSlotAtCssPoint(
      cv,
      e.clientX,
      e.clientY,
      lastRenderRef.current,
      expr.view,
      zoom,
      pan.x,
      pan.y,
      bundle || undefined
    );
    if (hit) {
      const additive = Boolean(e.ctrlKey || e.metaKey || e.shiftKey);
      handleSelectSlot(hit, e);
      if (!additive && e.button === 0 && inspectorTab === 'poses' && !(editExtreme === 'zero' && lockZeroDrag)) {
        const cDef = customSlotMap.get(hit);
        const isHitBody = cDef ? cDef.axisGroup === 'body' : hit in BODY_SLOT_META;
        const dragAxis: PoseAxis = isHitBody
          ? editAxis === 'pitch' || editAxis === 'bodyPitch'
            ? 'bodyPitch'
            : 'body'
          : editAxis === 'pitch' || editAxis === 'bodyPitch'
            ? 'pitch'
            : 'yaw';
        const curT = readSlotTransform(hit, dragAxis, editExtreme);
        layerDragRef.current = {
          active: true,
          slot: hit,
          axis: dragAxis,
          extreme: editExtreme,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startDx: curT.dx,
          startDy: curT.dy,
          moved: false,
        };
      }
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (elbowDragRef.current && pickingElbowPivot) {
      applyCanvasElbowPick(e.clientX, e.clientY);
      return;
    }
    if (panDragRef.current?.active) {
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      setPan({
        x: panDragRef.current.origX + dx / zoom,
        y: panDragRef.current.origY + dy / zoom,
      });
      return;
    }
    const drag = layerDragRef.current;
    const cv = stageCanvasRef.current;
    if (drag?.active && cv) {
      const dxCss = e.clientX - drag.startClientX;
      const dyCss = e.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(dxCss, dyCss) < 3) return;
      drag.moved = true;
      const rigDelta = cssDeltaToRigDelta(cv, dxCss, dyCss, expr.view, zoom, bundle || undefined);
      const signedDx = expr.flipX ? -rigDelta.dx : rigDelta.dx;
      const roundHalf = (v: number) => Math.round(v * 2) / 2;
      const nextDx = Math.max(-90, Math.min(90, roundHalf(drag.startDx + signedDx)));
      const nextDy = Math.max(-90, Math.min(90, roundHalf(drag.startDy + rigDelta.dy)));
      handleUpdateTransform(drag.axis, drag.extreme, drag.slot, { dx: nextDx, dy: nextDy }, true, true);
    }
  };

  const handleCanvasMouseUp = () => {
    elbowDragRef.current = false;
    layerDragRef.current = null;
    if (panDragRef.current) panDragRef.current.active = false;
  };

  const handleCanvasTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const cv = stageCanvasRef.current;
    if (!cv) return;
    if (e.touches.length >= 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      layerDragRef.current = null;
      elbowDragRef.current = false;
      touchGestureRef.current = {
        mode: 'pinch_pan',
        startDist: Math.max(10, dist),
        startZoom: zoom,
        startMidX: (t0.clientX + t1.clientX) * 0.5,
        startMidY: (t0.clientY + t1.clientY) * 0.5,
        origPanX: pan.x,
        origPanY: pan.y,
      };
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (pickingElbowPivot) {
        elbowDragRef.current = applyCanvasElbowPick(t.clientX, t.clientY);
        touchGestureRef.current = {
          mode: 'none',
          startDist: 0,
          startZoom: zoom,
          startMidX: t.clientX,
          startMidY: t.clientY,
          origPanX: pan.x,
          origPanY: pan.y,
        };
        return;
      }
      const hit = findSlotAtCssPoint(
        cv,
        t.clientX,
        t.clientY,
        lastRenderRef.current,
        expr.view,
        zoom,
        pan.x,
        pan.y,
        bundle || undefined
      );
      if (hit) {
        handleSelectSlot(hit);
        if (inspectorTab === 'poses' && !(editExtreme === 'zero' && lockZeroDrag)) {
          const cDef = customSlotMap.get(hit);
          const isHitBody = cDef ? cDef.axisGroup === 'body' : hit in BODY_SLOT_META;
          const dragAxis: PoseAxis = isHitBody
            ? editAxis === 'pitch' || editAxis === 'bodyPitch'
              ? 'bodyPitch'
              : 'body'
            : editAxis === 'pitch' || editAxis === 'bodyPitch'
              ? 'pitch'
              : 'yaw';
          const curT = readSlotTransform(hit, dragAxis, editExtreme);
          layerDragRef.current = {
            active: true,
            slot: hit,
            axis: dragAxis,
            extreme: editExtreme,
            startClientX: t.clientX,
            startClientY: t.clientY,
            startDx: curT.dx,
            startDy: curT.dy,
            moved: false,
          };
          touchGestureRef.current = {
            mode: 'drag_layer',
            startDist: 0,
            startZoom: zoom,
            startMidX: t.clientX,
            startMidY: t.clientY,
            origPanX: pan.x,
            origPanY: pan.y,
          };
        }
      }
    }
  };

  const handleCanvasTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const cv = stageCanvasRef.current;
    if (!cv) return;
    if (e.touches.length >= 2 && touchGestureRef.current?.mode === 'pinch_pan') {
      const g = touchGestureRef.current;
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const nextZoom = Math.max(0.5, Math.min(4, Number((g.startZoom * (dist / g.startDist)).toFixed(2))));
      const midX = (t0.clientX + t1.clientX) * 0.5;
      const midY = (t0.clientY + t1.clientY) * 0.5;
      setZoom(nextZoom);
      setPan({
        x: g.origPanX + (midX - g.startMidX) / nextZoom,
        y: g.origPanY + (midY - g.startMidY) / nextZoom,
      });
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (elbowDragRef.current && pickingElbowPivot) {
        applyCanvasElbowPick(t.clientX, t.clientY);
        return;
      }
      const drag = layerDragRef.current;
      if (drag?.active && touchGestureRef.current?.mode === 'drag_layer') {
        const dxCss = t.clientX - drag.startClientX;
        const dyCss = t.clientY - drag.startClientY;
        if (!drag.moved && Math.hypot(dxCss, dyCss) < 5) return;
        drag.moved = true;
        const rigDelta = cssDeltaToRigDelta(cv, dxCss, dyCss, expr.view, zoom, bundle || undefined);
        const signedDx = expr.flipX ? -rigDelta.dx : rigDelta.dx;
        const roundHalf = (v: number) => Math.round(v * 2) / 2;
        const nextDx = Math.max(-90, Math.min(90, roundHalf(drag.startDx + signedDx)));
        const nextDy = Math.max(-90, Math.min(90, roundHalf(drag.startDy + rigDelta.dy)));
        handleUpdateTransform(drag.axis, drag.extreme, drag.slot, { dx: nextDx, dy: nextDy }, true, true);
      }
    }
  };

  const handleCanvasTouchEnd = () => {
    elbowDragRef.current = false;
    layerDragRef.current = null;
    touchGestureRef.current = null;
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.9;
    setZoom((z) => Math.max(0.5, Math.min(4, Number((z * factor).toFixed(2)))));
  };

  const cameraViews = useMemo(() => getCameraViewsForBundle(bundle || undefined), [bundle]);
  const activeCharacterLabel =
    characterList.find((c) => c.id === activeCharacterId)?.name ||
    bundle?.rigDefinition.name ||
    'Sin personaje (Importar PSD)';

  const hasExistingProjectData = Boolean(
    bundle ||
      characterList.length > 0 ||
      (typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(SCENE_STORAGE_KEY)))
  );

  return (
    <div className="min-h-dvh h-dvh lg:h-screen flex flex-col bg-[#0F172A] text-slate-100 overflow-hidden">
      {/* Top Navigation Bar — Compact on Mobile (< lg), Full 3-Zone on Desktop */}
      <header className="h-[52px] lg:h-14 shrink-0 px-3 lg:px-5 pt-safe border-b border-slate-800/90 bg-[#0F172A] flex items-center justify-between gap-2 lg:gap-4">
        <div className="flex items-center gap-2 lg:gap-2.5 min-w-0 shrink">
          <button
            type="button"
            onClick={() => navigateSection(bundle ? 'studio' : 'psd')}
            className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Rig Studio 2D
          </button>

          {/* Multi-Character Switcher */}
          <div className="relative min-w-0" ref={charMenuRef}>
            <button
              type="button"
              onClick={() => setCharDropdownOpen((v) => !v)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 lg:py-1 text-xs rounded-md border border-slate-700/80 bg-[#141C2B] hover:bg-slate-800 text-slate-200 transition-colors cursor-pointer whitespace-nowrap min-h-[36px] lg:min-h-0"
              title="Cambiar personaje activo o importar uno nuevo desde PSD"
            >
              <Users className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span className="max-w-[100px] sm:max-w-[140px] truncate font-medium">{activeCharacterLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            {charDropdownOpen && (
              <div className="absolute left-0 top-full mt-1.5 w-64 rounded-lg border border-slate-700/90 bg-[#141C2B] shadow-xl z-50 overflow-hidden">
                <div className="px-3 py-2 border-b border-slate-800 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  Biblioteca de Personajes ({characterList.length})
                </div>
                <div className="max-h-60 overflow-y-auto studio-scroll divide-y divide-slate-800/60">
                  {characterList.length === 0 ? (
                    <div className="px-3 py-3 text-[11px] text-slate-400">
                      Todavía no hay personajes guardados. Importa un archivo .PSD para comenzar.
                    </div>
                  ) : (
                    characterList.map((char) => {
                      const isActive = char.id === activeCharacterId;
                      return (
                        <div
                          key={char.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                            isActive
                              ? 'bg-blue-600/15 text-blue-100'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectCharacter(char.id)}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="font-medium truncate">{char.name}</div>
                            <div className="text-[10px] text-slate-500 truncate font-mono">
                              {char.canvasWidth}×{char.canvasHeight}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCharacter(char.id);
                            }}
                            title="Eliminar personaje guardado"
                            className="p-1 rounded text-slate-400 hover:text-red-300 hover:bg-red-500/10 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCharDropdownOpen(false);
                    navigateSection('psd');
                  }}
                  className="w-full px-3 py-2 border-t border-slate-800 bg-[#0F172A] hover:bg-slate-800 text-xs font-medium text-blue-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nuevo Personaje (PSD)
                </button>
              </div>
            )}
          </div>

          {/* Single-file Portable Project Export & Import (desktop top bar; mobile uses Menu sheet) */}
          <div className="hidden lg:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={projectExportBusy || (!bundle && characterList.length === 0)}
              onClick={handleExportProject}
              title="Exportar proyecto completo (.rigproj.zip): personaje activo, escena, transcripción y biblioteca"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border border-slate-700/80 bg-[#141C2B] hover:bg-slate-800 text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                {projectExportBusy ? 'Exportando…' : 'Exportar'}
                {!projectExportBusy && <span className="hidden xl:inline"> proyecto</span>}
              </span>
            </button>

            <button
              type="button"
              disabled={projectImportBusy}
              onClick={() => projectImportInputRef.current?.click()}
              title="Importar proyecto portátil (.rigproj.zip)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border border-slate-700/80 bg-[#141C2B] hover:bg-slate-800 text-slate-200 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>
                Importar<span className="hidden xl:inline"> proyecto</span>
              </span>
            </button>

            <input
              ref={projectImportInputRef}
              type="file"
              accept=".zip,.rigproj.zip,application/zip"
              className="hidden"
              onChange={handleSelectProjectImportFile}
            />
          </div>
        </div>

        <nav className="hidden lg:flex items-center gap-5 text-xs font-medium">
          {(
            [
              ['studio', 'Estudio'],
              ['matrix', 'Guía de Personaje'],
              ['mouth', 'Boca en Acción'],
              ['sims', 'Taller de gestos'],
              ['scene', 'Escenas'],
              ['psd', 'Importar PSD'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => navigateSection(id)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                section === id
                  ? 'text-white border-blue-500'
                  : 'text-slate-400 hover:text-slate-100 border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigateSection('export')}
            className="hidden lg:inline-flex px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Exportar Pose JSON
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Abrir menú"
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md border border-slate-700/80 bg-[#141C2B] text-slate-200 hover:bg-slate-800 active:scale-95 transition-transform cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Navigation & Project Drawer (< lg) */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end bg-black/60 backdrop-blur-sm">
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setMobileNavOpen(false)}
            className="flex-1 w-full cursor-default"
          />
          <div className="bg-[#141C2B] border-t border-slate-700/80 rounded-t-3xl px-4 pt-3 pb-safe max-h-[82dvh] overflow-y-auto studio-scroll shadow-2xl">
            <div className="w-10 h-1.5 bg-slate-600/80 rounded-full mx-auto mb-3" />
            <div className="flex items-center justify-between mb-2">
              <span className="font-display text-sm font-semibold text-slate-100">Secciones y Proyecto</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Cerrar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="divide-y divide-slate-800/80">
              {(
                [
                  ['studio', 'Estudio'],
                  ['matrix', 'Guía de Personaje'],
                  ['mouth', 'Boca en Acción'],
                  ['sims', 'Taller de gestos'],
                  ['scene', 'Escenas'],
                  ['psd', 'Importar PSD'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    navigateSection(id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full min-h-[48px] px-3 flex items-center justify-between text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                    section === id ? 'text-blue-300 bg-blue-600/10' : 'text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  <span>{label}</span>
                  {section === id && <Check className="w-4 h-4 text-blue-400" />}
                </button>
              ))}
            </div>
            <div className="mt-4 pt-3 border-t border-slate-800 space-y-2 pb-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={projectExportBusy || (!bundle && characterList.length === 0)}
                  onClick={() => {
                    setMobileNavOpen(false);
                    handleExportProject();
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 text-xs font-medium rounded-xl border border-slate-700/80 bg-[#0F172A] text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{projectExportBusy ? 'Exportando…' : 'Exportar'}</span>
                </button>
                <button
                  type="button"
                  disabled={projectImportBusy}
                  onClick={() => {
                    setMobileNavOpen(false);
                    projectImportInputRef.current?.click();
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 text-xs font-medium rounded-xl border border-slate-700/80 bg-[#0F172A] text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Importar</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  navigateSection('export');
                }}
                className="w-full min-h-[48px] px-4 text-sm font-medium rounded-xl bg-blue-600 hover:bg-blue-500 text-white active:scale-[0.98] transition-transform cursor-pointer"
              >
                Exportar Pose JSON
              </button>
            </div>
          </div>
        </div>
      )}

      {projectNotice && (
        <div
          className={`px-5 py-1.5 text-xs border-b flex items-center justify-between gap-3 ${
            projectNotice.kind === 'ok'
              ? 'bg-emerald-950/60 border-emerald-700/50 text-emerald-200'
              : 'bg-red-950/60 border-red-700/50 text-red-200'
          }`}
        >
          <span className="truncate">{projectNotice.text}</span>
          <button
            type="button"
            onClick={() => setProjectNotice(null)}
            className="p-0.5 rounded hover:bg-white/10 cursor-pointer shrink-0"
            title="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {bundle && (
        <main className={section === 'scene' ? 'flex-1 overflow-y-auto studio-scroll' : 'hidden'}>
          <Suspense
            fallback={
              <div className="p-8 text-center text-xs text-slate-400">
                Cargando Director de Escenas…
              </div>
            }
          >
            <SceneDirectorView
              bundle={bundle}
              profile={profile}
              studioExpr={expr}
              library={expressionLibrary}
              animatedGestures={animatedGestures}
              onEditGestureInStudio={handleStartSceneGestureEdit}
              pendingGestureCommit={sceneCommitSignal}
              externalSceneLoad={externalSceneLoad}
              onRegisterSnapshotGetter={registerSceneSnapshotGetter}
            />
          </Suspense>
        </main>
      )}

      {bootingSaved ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div className="text-sm font-medium text-slate-300">
            Verificando biblioteca de personajes…
          </div>
        </div>
      ) : section === 'psd' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <Suspense
            fallback={
              <div className="p-8 text-center text-xs text-slate-400">
                Cargando Importador .PSD…
              </div>
            }
          >
            <PsdImporterView
            bundle={bundle}
            activeCharacterId={activeCharacterId}
            profile={profile}
            lastImport={lastPsdImport}
            onImportComplete={(res) => {
              setBundle(res.bundle);
              setLastPsdImport(res);
              if (res.mode === 'new_character' || !bundle) {
                const freshProfile = createNeutralPoseProfile(res.characterName);
                setProfile(freshProfile);
                setHistoryPast([]);
                setHistoryFuture([]);
                setActiveCharIdState(res.bundle.rigDefinition.id);
              }
              setExpr((prev) => applyNeutralPoseForView(prev, res.bundle));
              setSelectedSlot((prev) => clampSelectedSlotForBundle(prev, res.bundle));
            }}
            onUpdateBundleAndDef={(rebuilt) => {
              setBundle(rebuilt);
              setExpr((prev) => applyNeutralPoseForView(prev, rebuilt));
              setSelectedSlot((prev) => clampSelectedSlotForBundle(prev, rebuilt));
            }}
            onSaveCharacter={async (name, mode, bundleToSave) => {
              const targetId =
                mode === 'new_character' || !activeCharacterId
                  ? bundleToSave.rigDefinition.id.startsWith('char_')
                    ? bundleToSave.rigDefinition.id
                    : `char_${Date.now()}`
                  : activeCharacterId;
              const finalProfile =
                mode === 'new_character' || !activeCharacterId
                  ? createNeutralPoseProfile(name)
                  : profile;
              await saveCustomCharacter(targetId, name, bundleToSave, finalProfile);
              setActiveCharacterId(targetId);
              setActiveCharIdState(targetId);
              setCharacterList(loadCharacterIndex());
              const finalBundle: RigAssetBundle = {
                ...bundleToSave,
                rigDefinition: { ...bundleToSave.rigDefinition, id: targetId, name },
              };
              setBundle(finalBundle);
              setProfile(finalProfile);
            }}
            onReturnToStudio={() => setSection('studio')}
            />
          </Suspense>
        </main>
      ) : !bundle ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div className="max-w-md rounded-xl border border-slate-800 bg-[#141C2B] p-6 space-y-4">
            {loadError ? (
              <p className="text-sm font-medium text-red-300">{loadError}</p>
            ) : (
              <>
                <div className="w-11 h-11 rounded-lg bg-blue-600/15 border border-blue-500/30 flex items-center justify-center mx-auto text-blue-400">
                  <FileUp className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-100">
                    No hay ningún personaje cargado
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    El estudio comienza vacío para trabajar con el esquema de capas estandarizado.
                    Importa un archivo .PSD para activar el Estudio, Guía de Personaje y Escenas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSection('psd')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white cursor-pointer"
                >
                  <FileUp className="w-4 h-4" />
                  Ir a Importar PSD y Guía Oficial
                </button>
              </>
            )}
          </div>
        </div>
      ) : section === 'scene' ? null : section === 'matrix' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Cargando Guía de Personaje…</div>}>
            <ExpressionMatrixView
              bundle={bundle}
              profile={profile}
              currentExpr={expr}
              expressionLibrary={expressionLibrary}
              onSelectPatch={(patch) => {
                updateExpr(patch);
                setSection('studio');
              }}
              onOpenLibraryItemInStudio={(item) => {
                updateExpr(
                  gestureToExpressionPatch(item, bundle.capabilities, expr.ang, bundle.rigDefinition)
                );
                setSection('studio');
                setInspectorTab('expressions');
              }}
              onUpsertLibraryItem={handleUpsertLibraryItem}
              onDuplicateLibraryItem={handleDuplicateLibraryItem}
              onDeleteLibraryItem={handleDeleteLibraryItem}
              onResetDefaultLibrary={handleResetDefaultLibrary}
              onSaveBodyPose={handleSaveBodyPose}
              onDeleteBodyPose={handleDeleteBodyPose}
            />
          </Suspense>
        </main>
      ) : section === 'mouth' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Cargando Bocas…</div>}>
            <MouthActionView
              bundle={bundle}
              profile={profile}
              ang={expr.ang}
              onChangeAngle={(ang) => updateExpr({ ang })}
            />
          </Suspense>
        </main>
      ) : section === 'sims' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Cargando Taller de gestos…</div>}>
            <AnimationSimView
              bundle={bundle}
              profile={profile}
              baseExpr={expr}
              animatedGestures={animatedGestures}
              onUpsertAnimatedGesture={handleUpsertAnimatedGesture}
              onDeleteAnimatedGesture={handleDeleteAnimatedGesture}
            />
          </Suspense>
        </main>
      ) : section === 'export' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Cargando Exportación…</div>}>
            <PoseExportView
              bundle={bundle}
              profile={profile}
              expr={expr}
              onImportProfileJson={(imported) => {
                commitProfileChange(() => imported);
                setSection('studio');
              }}
            />
          </Suspense>
        </main>
      ) : (
        /* 3-Column Rig Studio Workspace (stacks cleanly into live-split sheets on < lg) */
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Left Outliner */}
          <aside
            className={`${
              mobilePanel === 'layers'
                ? 'flex flex-1 min-h-0 w-full order-2 rounded-t-2xl border-t border-slate-700/80'
                : 'hidden'
            } lg:flex lg:order-1 lg:w-[272px] lg:rounded-none lg:border-t-0 lg:border-r lg:border-slate-800/90 shrink-0 bg-[#141C2B] flex-col min-h-0`}
          >
            <div className="lg:hidden shrink-0 px-3 py-2 border-b border-slate-800/90 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-100">Capas del Rig</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileSheetExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-700/80 bg-[#0F172A] text-slate-200 cursor-pointer"
                >
                  {mobileSheetExpanded ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      Ver personaje
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      Expandir
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetExpanded(false);
                    setMobilePanel('inspector');
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-blue-600 text-white cursor-pointer"
                >
                  Ajustes →
                </button>
              </div>
            </div>
            {sceneGestureSession ? (
              <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-4">
                <div className="pb-3 border-b border-slate-800/80 space-y-1">
                  <div className="text-[11px] font-medium text-blue-300">
                    Apartado de Actuación en Escena
                  </div>
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {sceneGestureSession.gesture.name || 'Actuación sin título'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Escena: {sceneGestureSession.sceneName} · Poses clave ±1 protegidas
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Nombre de la Actuación</span>
                    <input
                      type="text"
                      value={sceneGestureSession.gesture.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSceneGestureSession((prev) =>
                          prev
                            ? { ...prev, gesture: { ...prev.gesture, name: val } }
                            : null
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Categoría</span>
                    <select
                      value={sceneGestureSession.gesture.category}
                      onChange={(e) => {
                        const val = e.target.value as GestureCategory;
                        setSceneGestureSession((prev) =>
                          prev
                            ? { ...prev, gesture: { ...prev.gesture, category: val } }
                            : null
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    >
                      {GESTURE_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Dinámica de entrada</span>
                    <select
                      value={sceneGestureSession.gesture.entryDynamic}
                      onChange={(e) => {
                        const val = e.target.value as GestureEntryDynamic;
                        setSceneGestureSession((prev) =>
                          prev
                            ? { ...prev, gesture: { ...prev.gesture, entryDynamic: val } }
                            : null
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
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

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Mouth Chart al hablar</span>
                    <select
                      value={sceneGestureSession.gesture.patch.mouthChart}
                      onChange={(e) => {
                        const val = e.target.value as MouthChartId;
                        setSceneGestureSession((prev) =>
                          prev
                            ? {
                                ...prev,
                                gesture: {
                                  ...prev.gesture,
                                  patch: { ...prev.gesture.patch, mouthChart: val },
                                },
                              }
                            : null
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    >
                      {bundle.capabilities.mouthCharts.map((mc) => (
                        <option key={mc} value={mc}>
                          {mc}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Notas del gesto</span>
                    <textarea
                      rows={2}
                      value={sceneGestureSession.gesture.description}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSceneGestureSession((prev) =>
                          prev
                            ? { ...prev, gesture: { ...prev.gesture, description: val } }
                            : null
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100 resize-none"
                    />
                  </label>
                </div>

                <div className="pt-3 border-t border-slate-800/80 space-y-2">
                  <div className="text-[11px] text-slate-400">
                    Vista de Previsualización (el gesto es independiente de la vista)
                  </div>
                  <div
                    className={`grid gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-md ${
                      availableAngles.length <= 2 ? 'grid-cols-2' : 'grid-cols-3'
                    }`}
                  >
                    {availableAngles.map((angOption) => (
                      <button
                        key={angOption}
                        type="button"
                        onClick={() => updateExpr({ ang: angOption })}
                        className={`py-1.5 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer truncate ${
                          expr.ang === angOption
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {HEAD_ANGLE_LABELS[angOption]}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-slate-800 bg-[#0F172A] text-xs text-slate-300 cursor-pointer">
                    <span>Espejo Horizontal (3/4 Inv.)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(expr.flipX)}
                      onChange={(e) => updateExpr({ flipX: e.target.checked })}
                      className="accent-blue-500"
                    />
                  </label>
                </div>

                {sceneGestureSession.isMasterOverride && (
                  <button
                    type="button"
                    onClick={handleRevertSceneGestureEdit}
                    className="w-full py-1.5 px-2.5 text-xs rounded border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 cursor-pointer"
                  >
                    Restaurar original de Biblioteca
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="p-3 border-b border-slate-800/80 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Vista del Personaje</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 truncate max-w-[110px]">
                      {bundle.rigDefinition.rigMode === 'flexible_standard'
                        ? 'Flexible'
                        : bundle.isPsd
                          ? 'PSD'
                          : 'Aren Base'}
                    </span>
                  </div>
                  <div
                    className={`grid gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-md ${
                      availableAngles.length <= 2 ? 'grid-cols-2' : 'grid-cols-3'
                    }`}
                  >
                    {availableAngles.map((angOption) => (
                      <button
                        key={angOption}
                        type="button"
                        onClick={() =>
                          setExpr((prev) => {
                            const next = applyNeutralPoseForView(prev, bundle, angOption);
                            return { ...next, yaw: 0, tsh: null };
                          })
                        }
                        className={`py-1.5 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer truncate ${
                          expr.ang === angOption
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {HEAD_ANGLE_LABELS[angOption]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-3">
                  <div className="flex items-center gap-1 p-0.5 bg-[#0F172A] border border-slate-800 rounded-md">
                    <button
                      type="button"
                      onClick={() => setOutlinerMode('groups')}
                      className={`flex-1 py-1 px-2 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        outlinerMode === 'groups'
                          ? 'bg-slate-800 text-slate-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Grupos
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutlinerMode('zstack')}
                      className={`flex-1 py-1 px-2 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        outlinerMode === 'zstack'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Orden Z
                    </button>
                  </div>

                  {outlinerMode === 'zstack' ? (
                    <ZStackOutliner
                      entriesTopFirst={globalZStackTopFirst}
                      selectedSlot={selectedSlot}
                      selectedSlots={selectedSlots}
                      showSelection={showOutlinerSelection}
                      hiddenSlots={hiddenSlots}
                      hasCustomOrder={hasZOverridesForAng}
                      onSelectEntry={(slotId, isAdditive, armPass) => {
                        handleSelectSlot(slotId, {
                          ctrlKey: isAdditive,
                          metaKey: isAdditive,
                        } as React.MouseEvent);
                        if (armPass === 'Behind' || armPass === 'Front') {
                          setArmEditTarget('upper');
                        }
                        setInspectorTab('poses');
                      }}
                      onToggleHide={handleToggleHideEntry}
                      onShowAll={handleShowAllLayers}
                      onReorder={handleReorderZStack}
                      onResetOrder={handleResetZOverrides}
                    />
                  ) : (
                  <div className="space-y-4">
                  <div className="space-y-1">
                    <div className="px-2 flex items-center justify-between text-[11px] font-medium text-slate-400">
                      <span>Jerarquía · Grupos</span>
                      <div className="flex items-center gap-2">
                        {hiddenSlots.size > 0 && (
                          <button
                            type="button"
                            onClick={handleShowAllLayers}
                            className="text-[10px] text-cyan-300 hover:text-cyan-200 cursor-pointer whitespace-nowrap"
                          >
                            Mostrar todo ({hiddenSlots.size})
                          </button>
                        )}
                        {hasZOverridesForAng ? (
                          <button
                            type="button"
                            onClick={handleResetZOverrides}
                            className="text-[10px] text-amber-400 hover:text-amber-300 cursor-pointer whitespace-nowrap"
                            title="Restaurar orden anatómico automático"
                          >
                            Restaurar Z
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-500 whitespace-nowrap">Auto</span>
                        )}
                      </div>
                    </div>
                    <div
                      className="px-1 pt-1 flex flex-wrap items-center gap-1"
                      title="Selección rápida para editar varias capas a la vez (Ctrl/Cmd+clic para sumar o quitar). Independiente de padre–hijo."
                    >
                      {(
                        [
                          ['head', 'Cabeza'],
                          ['features', 'Rasgos'],
                          ['ears', 'Orejas'],
                        ] as const
                      )
                        .filter(
                          ([grpId]) =>
                            getOutlinerQuickGroupSlots(
                              grpId,
                              bundle.capabilities.availableHeadSlots,
                              expr.ang
                            ).length > 0
                        )
                        .map(([grpId, lbl]) => (
                          <button
                            key={grpId}
                            type="button"
                            onClick={() => handleSelectQuickGroup(grpId)}
                            className="px-1.5 py-0.5 text-[10px] rounded border border-slate-700/80 bg-[#0F172A] hover:bg-slate-800 text-slate-300 cursor-pointer whitespace-nowrap"
                          >
                            {lbl}
                          </button>
                        ))}
                      {showOutlinerSelection && selectedSlots.length > 1 ? (
                        <button
                          type="button"
                          onClick={handleClearMultiSelect}
                          className="ml-auto px-1.5 py-0.5 text-[10px] font-mono rounded border border-cyan-500/40 bg-cyan-500/15 text-cyan-200 cursor-pointer"
                          title="Volver a selección de una sola capa"
                        >
                          {selectedSlots.length} sel ×
                        </button>
                      ) : (
                        <span className="ml-auto text-[10px] text-slate-500 whitespace-nowrap">
                          Ctrl+clic: multiselección
                        </span>
                      )}
                    </div>

                    {(() => {
                      const headCollapsed = Boolean(collapsedGroups.head);
                      const headGroupSlots = getOutlinerQuickGroupSlots(
                        'head',
                        bundle.capabilities.availableHeadSlots,
                        expr.ang
                      );
                      return (
                        <>
                          <div className="w-full px-1 py-0.5 mt-1 flex items-center justify-between text-[11px] font-medium text-slate-400 rounded hover:bg-slate-800/50">
                            <div className="flex items-center gap-0.5 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedGroups((prev) => ({ ...prev, head: !prev.head }))
                                }
                                className="p-0.5 rounded hover:bg-slate-700/60 text-slate-500 hover:text-slate-200 cursor-pointer"
                                aria-label={headCollapsed ? 'Desplegar cabeza' : 'Plegar cabeza'}
                                title={headCollapsed ? 'Desplegar grupo' : 'Plegar grupo'}
                              >
                                {headCollapsed ? (
                                  <ChevronRight className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSelectQuickGroup('head')}
                                className="flex-1 text-left px-1 py-0.5 truncate hover:text-cyan-200 cursor-pointer"
                                title="Seleccionar todas las piezas de la cabeza (cráneo, cabello, orejas y cara)"
                              >
                                Cabeza
                              </button>
                            </div>
                            <span className="px-1 text-[10px] font-mono tabular-nums text-slate-500">
                              {headGroupSlots.length}
                            </span>
                          </div>

                {!headCollapsed && effectiveHeadStackTopFirst.map((dSlot) => {
                  const yawKeys = getHeadAxisKeys(profile, expr.ang, 'yaw');
                  const pitchKeys = getHeadAxisKeys(profile, expr.ang, 'pitch');

                  const renderHeadSubSlotButton = (slot: HeadSlotId) => {
                    const isSel = showOutlinerSelection && selectedSlot === slot;
                    const isMultiSel = showOutlinerSelection && !isSel && selectedSlots.includes(slot);
                    const ev = evaluateHeadSlot(slot, expr.yaw, expr.pitch, yawKeys, pitchKeys);
                    const changed =
                      Math.abs(ev.dx) > 0.2 ||
                      Math.abs(ev.dy) > 0.2 ||
                      Math.abs(ev.scaleX - 1) > 0.004;
                    const subZOffset = profile.zOverrides?.[expr.ang]?.[slot] ?? 0;
                    const mapping = resolveOutlinerSlotMapping(slot, bundle, expr, false);
                    const node = bundle.nodes[mapping.activeNodeKey];
                    const editedInView = hasSlotStudioEdits(slot, expr.ang, profile, false, false);
                    const provTitle = node
                      ? `${node.provenanceDetail || ''}${editedInView ? ' · Editada en Estudio' : ''}`
                      : 'Sin capa asignada en esta vista';
                    const slotDepth = Math.min(getHierarchyDepth(slot, effectiveParentRules), 3);
                    const faceDepthPad =
                      slotDepth >= 3
                        ? 'pl-6'
                        : slotDepth === 2
                          ? 'pl-4'
                          : slotDepth === 1
                            ? 'pl-3'
                            : 'pl-2';
                    const hasCustomParent = hasCustomParentOverride(
                      bundle.rigDefinition,
                      expr.ang,
                      slot
                    );
                    const hasViewOverride = hasViewParentOverride(
                      bundle.rigDefinition,
                      expr.ang,
                      slot
                    );
                    const customParentName = hasCustomParent
                      ? getParentShortLabel(
                          effectiveParentRules[slot]?.parentSlotId || 'root',
                          bundle.capabilities.customSlots
                        )
                      : null;

                    return (
                      <div
                        key={slot}
                        title={provTitle}
                        className={`group flex items-center justify-between gap-1 ${faceDepthPad} pr-2 py-1 rounded text-xs transition-colors ${
                          isSel
                            ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                            : isMultiSel
                              ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                              : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            handleSelectSlot(slot, e);
                            setInspectorTab('poses');
                          }}
                          className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate">
                              {getSlotMeta(slot, bundle.capabilities.customSlots, expr.ang).label.split(' (')[0]}
                            </span>
                            {customParentName && (
                              <span
                                title={
                                  hasViewOverride
                                    ? `Padre en ${HEAD_ANGLE_LABELS[expr.ang]}: ${customParentName}`
                                    : `Padre personalizado: ${customParentName}`
                                }
                                className="text-[9px] text-amber-300/85 font-mono truncate max-w-[64px] shrink-0"
                              >
                                ↳{customParentName}
                                {hasViewOverride ? '*' : ''}
                              </span>
                            )}
                            {node?.provenance === 'png_custom' ? (
                              <ImagePlus className="w-3 h-3 text-emerald-400 shrink-0" />
                            ) : node?.provenance === 'mirrored' ? (
                              <FlipHorizontal2 className="w-3 h-3 text-cyan-400 shrink-0" />
                            ) : node?.provenance === 'shared' ? (
                              <span
                                title={editedInView ? 'Heredada de Shared/ · Editada en Estudio' : 'Heredada de Shared/'}
                                className="inline-flex shrink-0"
                              >
                                <Link2
                                  className={`w-3 h-3 ${
                                    editedInView ? 'text-amber-400' : 'text-cyan-400/90'
                                  }`}
                                />
                              </span>
                            ) : null}
                            {(() => {
                              const tripletInfo = node
                                ? getNodeTripletInfo(bundle.nodes, mapping.activeNodeKey)
                                : null;
                              return tripletInfo?.hasTriplet ? (
                                <span
                                  title={formatTripletTooltip(tripletInfo)}
                                  className="px-1 py-px rounded border border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-300 shrink-0"
                                >
                                  C/S/L
                                </span>
                              ) : null;
                            })()}
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            {subZOffset !== 0 && (
                              <span className="text-[10px] font-mono tabular-nums text-amber-400">
                                Z{subZOffset > 0 ? `+${subZOffset}` : subZOffset}
                              </span>
                            )}
                            {changed && (
                              <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                {ev.dx !== 0 ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}` : ''}
                                {Math.abs(ev.scaleX - 1) > 0.004
                                  ? ` · ${Math.round(ev.scaleX * 100)}%`
                                  : ''}
                              </span>
                            )}
                          </span>
                        </button>
                        <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleHideSlot(slot)}
                            title={
                              isSlotHiddenInPreview(hiddenSlots, slot)
                                ? 'Mostrar capa en vista previa'
                                : 'Ocultar capa temporalmente'
                            }
                            aria-label={
                              isSlotHiddenInPreview(hiddenSlots, slot)
                                ? `Mostrar ${getSlotMeta(slot, bundle.capabilities.customSlots, expr.ang).label}`
                                : `Ocultar ${getSlotMeta(slot, bundle.capabilities.customSlots, expr.ang).label}`
                            }
                            className={`p-0.5 rounded hover:bg-slate-700 cursor-pointer ${
                              isSlotHiddenInPreview(hiddenSlots, slot)
                                ? 'text-cyan-300 opacity-100'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {isSlotHiddenInPreview(hiddenSlots, slot) ? (
                              <EyeOff className="w-3 h-3" />
                            ) : (
                              <Eye className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNudgeLayerZ(slot, 1)}
                            title="Subir capa en Z (más al frente)"
                            aria-label={`Subir Z de ${getSlotMeta(slot, bundle.capabilities.customSlots, expr.ang).label}`}
                            className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNudgeLayerZ(slot, -1)}
                            title="Bajar capa en Z (más atrás)"
                            aria-label={`Bajar Z de ${getSlotMeta(slot, bundle.capabilities.customSlots, expr.ang).label}`}
                            className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  };

                  if (dSlot === 'faceBlock') {
                    if (expr.ang === 'back34' || expr.ang === 'back0') return null;
                    const visibleCoreFaceSubs = CORE_FACE_SUB_SLOTS.filter((slot) => {
                      if (!bundle.capabilities.availableHeadSlots.includes(slot)) return false;
                      if (expr.ang === 'profile' && (slot === 'farEye' || slot === 'farBrow')) {
                        return false;
                      }
                      return true;
                    });
                    const visibleSkinFeatures = SKIN_FEATURE_SUB_SLOTS.filter((slot) =>
                      bundle.capabilities.availableHeadSlots.includes(slot)
                    );
                    if (visibleCoreFaceSubs.length === 0 && visibleSkinFeatures.length === 0) {
                      return null;
                    }
                    const faceCollapsed = Boolean(collapsedGroups.face);
                    const featuresCollapsed = Boolean(collapsedGroups.features);
                    return (
                      <div key="faceBlock" className="pt-1 pb-1 space-y-1">
                        {visibleCoreFaceSubs.length > 0 && (
                          <div className="space-y-0.5">
                            <div className="w-full px-1 py-0.5 flex items-center justify-between text-[10px] font-medium text-slate-400 rounded hover:bg-slate-800/50">
                              <div className="flex items-center gap-0.5 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedGroups((prev) => ({ ...prev, face: !prev.face }))
                                  }
                                  className="p-0.5 rounded hover:bg-slate-700/60 text-slate-500 hover:text-slate-200 cursor-pointer"
                                  aria-label={faceCollapsed ? 'Desplegar cara' : 'Plegar cara'}
                                  title={faceCollapsed ? 'Desplegar grupo' : 'Plegar grupo'}
                                >
                                  {faceCollapsed ? (
                                    <ChevronRight className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditAxis((cur) => mapAxisPreservingOrientation(cur, 'head'));
                                    setSelectedSlots(visibleCoreFaceSubs);
                                    setSelectedSlot(visibleCoreFaceSubs[0]);
                                    setInspectorMode('piece');
                                    setAutoRigNotice(null);
                                    setInspectorTab('poses');
                                  }}
                                  className="flex-1 text-left px-1 py-0.5 truncate hover:text-cyan-200 cursor-pointer"
                                  title="Seleccionar ojos, cejas, nariz y boca/cara"
                                >
                                  {expr.ang === 'profile' ? 'Cara (Perfil 1 lado)' : 'Cara'}
                                </button>
                              </div>
                              <span className="px-1 text-[10px] font-mono tabular-nums text-slate-500">
                                {visibleCoreFaceSubs.length}
                              </span>
                            </div>
                            {!faceCollapsed && visibleCoreFaceSubs.map(renderHeadSubSlotButton)}
                          </div>
                        )}
                        {visibleSkinFeatures.length > 0 && (
                          <div className="space-y-0.5">
                            <div className="w-full px-1 py-0.5 flex items-center justify-between text-[10px] font-medium text-slate-400 rounded hover:bg-slate-800/50">
                              <div className="flex items-center gap-0.5 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedGroups((prev) => ({
                                      ...prev,
                                      features: !prev.features,
                                    }))
                                  }
                                  className="p-0.5 rounded hover:bg-slate-700/60 text-slate-500 hover:text-slate-200 cursor-pointer"
                                  aria-label={featuresCollapsed ? 'Desplegar rasgos' : 'Plegar rasgos'}
                                  title={featuresCollapsed ? 'Desplegar grupo' : 'Plegar grupo'}
                                >
                                  {featuresCollapsed ? (
                                    <ChevronRight className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditAxis((cur) => mapAxisPreservingOrientation(cur, 'head'));
                                    setSelectedSlots(visibleSkinFeatures);
                                    setSelectedSlot(visibleSkinFeatures[0]);
                                    setInspectorMode('piece');
                                    setAutoRigNotice(null);
                                    setInspectorTab('poses');
                                  }}
                                  className="flex-1 text-left px-1 py-0.5 truncate hover:text-cyan-200 cursor-pointer"
                                  title="Seleccionar lunar y vello facial"
                                >
                                  Rasgos
                                </button>
                              </div>
                              <span className="px-1 text-[10px] font-mono tabular-nums text-slate-500">
                                {visibleSkinFeatures.length}
                              </span>
                            </div>
                            {!featuresCollapsed && visibleSkinFeatures.map(renderHeadSubSlotButton)}
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (dSlot === 'neck') {
                    // En el Outliner el grupo unificado Cuello se muestra dentro de Cuerpo,
                    // pero getEffectiveHeadZOrder mantiene su Z real sobre el cabello trasero.
                    return null;
                  }

                  const hairPair = frontBackPairs.find((p) => p.pairId === 'hair') || null;
                  if (hairPair && (dSlot === 'backHair' || dSlot === 'middleLock')) {
                    return null;
                  }
                  if (hairPair && dSlot === 'frontHair') {
                    const pairMembers = [
                      hairPair.frontSlot,
                      ...hairPair.middleSlots,
                      hairPair.backSlot,
                    ] as HeadSlotId[];
                    const isHairPairSel =
                      showOutlinerSelection &&
                      (activeFrontBackPair?.pairId === 'hair' ||
                        selectedSlot === 'frontHair');
                    const isHairPairMulti =
                      showOutlinerSelection &&
                      !isHairPairSel &&
                      pairMembers.some((s) => selectedSlots.includes(s));
                    const isHairOpen =
                      Boolean(expandedFrontBackPairs.hair) ||
                      (showOutlinerSelection &&
                        pairMembers.includes(selectedSlot as HeadSlotId) &&
                        selectedSlots.length === 1);
                    const fEv = evaluateHeadSlot(
                      'frontHair',
                      expr.yaw,
                      expr.pitch,
                      yawKeys,
                      pitchKeys
                    );
                    const fChanged =
                      Math.abs(fEv.dx) > 0.2 ||
                      Math.abs(fEv.dy) > 0.2 ||
                      Math.abs(fEv.scaleX - 1) > 0.004;
                    const fZOffset = profile.zOverrides?.[expr.ang]?.frontHair ?? 0;
                    const fMapping = resolveOutlinerSlotMapping('frontHair', bundle, expr, false);
                    const fNode = bundle.nodes[fMapping.activeNodeKey];
                    const fEdited = hasSlotStudioEdits('frontHair', expr.ang, profile, false, false);
                    const fTriplet = fNode
                      ? getNodeTripletInfo(bundle.nodes, fMapping.activeNodeKey)
                      : null;
                    return (
                      <div key="hair-unified" className="space-y-0.5">
                        <div
                          title="Cabello unificado (Frontal + Trasero con compresión W% independiente)"
                          className={`group flex items-center justify-between gap-1 pl-2 pr-2 py-1.5 rounded text-xs transition-colors ${
                            isHairPairSel
                              ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                              : isHairPairMulti
                                ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                                : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                          }`}
                        >
                          <div className="flex-1 min-w-0 flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedFrontBackPairs((prev) => ({
                                  ...prev,
                                  hair: !isHairOpen,
                                }))
                              }
                              title="Mostrar/ocultar subcapas Frontal, Mechón y Trasero"
                              aria-label="Desplegar Cabello"
                              className="p-0.5 -ml-1 rounded hover:bg-slate-700/80 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
                            >
                              {isHairOpen ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                  handleSelectSlot('frontHair', e);
                                } else {
                                  setEditAxis((cur) => mapAxisPreservingOrientation(cur, 'head'));
                                  setSelectedSlots(pairMembers);
                                  setSelectedSlot('frontHair');
                                  setInspectorMode('piece');
                                  setAutoRigNotice(null);
                                }
                                setInspectorTab('poses');
                              }}
                              className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span className="truncate">Cabello</span>
                                {fNode?.provenance === 'shared' && (
                                  <Link2
                                    className={`w-3 h-3 shrink-0 ${
                                      fEdited ? 'text-amber-400' : 'text-cyan-400/90'
                                    }`}
                                  />
                                )}
                                <span className="px-1 py-px rounded border border-purple-500/35 bg-purple-500/10 text-[9px] leading-none text-purple-200 shrink-0">
                                  {hairPair.middleSlots.length > 0
                                    ? 'Frente + Medio + Trasero'
                                    : 'Frente + Trasero'}
                                </span>
                                {fTriplet?.hasTriplet && (
                                  <span
                                    title={formatTripletTooltip(fTriplet)}
                                    className="px-1 py-px rounded border border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-300 shrink-0"
                                  >
                                    C/S/L
                                  </span>
                                )}
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                {fZOffset !== 0 && (
                                  <span className="text-[10px] font-mono tabular-nums text-amber-400">
                                    Z{fZOffset > 0 ? `+${fZOffset}` : fZOffset}
                                  </span>
                                )}
                                {fChanged && (
                                  <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                    {fEv.dx !== 0
                                      ? `${fEv.dx > 0 ? '+' : ''}${Math.round(fEv.dx)}`
                                      : ''}
                                    {Math.abs(fEv.scaleX - 1) > 0.004
                                      ? ` · ${Math.round(fEv.scaleX * 100)}%`
                                      : ''}
                                  </span>
                                )}
                              </span>
                            </button>
                          </div>
                          <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleNudgeLayerZ('frontHair', 1)}
                              title="Subir Frontal en Z"
                              aria-label="Subir Z de Cabello Frontal"
                              className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleNudgeLayerZ('frontHair', -1)}
                              title="Bajar Frontal en Z"
                              aria-label="Bajar Z de Cabello Frontal"
                              className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {isHairOpen &&
                          pairMembers.map((subSlot) => {
                            const isSubSel =
                              showOutlinerSelection &&
                              selectedSlot === subSlot &&
                              selectedSlots.length === 1;
                            const subEv = evaluateHeadSlot(
                              subSlot,
                              expr.yaw,
                              expr.pitch,
                              yawKeys,
                              pitchKeys
                            );
                            const subZ = profile.zOverrides?.[expr.ang]?.[subSlot] ?? 0;
                            const subMap = resolveOutlinerSlotMapping(subSlot, bundle, expr, false);
                            const subNode = bundle.nodes[subMap.activeNodeKey];
                            const subTriplet = subNode
                              ? getNodeTripletInfo(bundle.nodes, subMap.activeNodeKey)
                              : null;
                            const subLabel =
                              subSlot === 'frontHair'
                                ? 'Frontal'
                                : subSlot === 'middleLock'
                                  ? 'Mechón Medio'
                                  : 'Trasero';
                            return (
                              <div
                                key={subSlot}
                                className={`group flex items-center justify-between gap-1 pl-7 pr-2 py-1 rounded text-[11px] transition-colors ${
                                  isSubSel
                                    ? 'bg-blue-600/25 text-blue-200 border border-blue-500/45'
                                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    handleSelectSlot(subSlot, e);
                                    setInspectorTab('poses');
                                  }}
                                  className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                                >
                                  <span className="flex items-center gap-1 min-w-0">
                                    <span className="truncate">↳ {subLabel}</span>
                                    {subTriplet?.hasTriplet && (
                                      <span
                                        title={formatTripletTooltip(subTriplet)}
                                        className="px-1 py-px rounded border border-cyan-500/35 bg-cyan-500/10 text-[8px] font-mono leading-none text-cyan-300 shrink-0"
                                      >
                                        C/S/L
                                      </span>
                                    )}
                                  </span>
                                  <span className="flex items-center gap-1 font-mono tabular-nums text-[9px] shrink-0">
                                    {subZ !== 0 && (
                                      <span className="text-amber-400">
                                        Z{subZ > 0 ? `+${subZ}` : subZ}
                                      </span>
                                    )}
                                    {(Math.abs(subEv.dx) > 0.2 ||
                                      Math.abs(subEv.scaleX - 1) > 0.004) && (
                                      <span className="text-slate-400">
                                        {Math.abs(subEv.dx) > 0.2
                                          ? `${subEv.dx > 0 ? '+' : ''}${Math.round(subEv.dx)}`
                                          : ''}
                                        {Math.abs(subEv.scaleX - 1) > 0.004
                                          ? ` · ${Math.round(subEv.scaleX * 100)}%`
                                          : ''}
                                      </span>
                                    )}
                                  </span>
                                </button>
                                <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleNudgeLayerZ(subSlot, 1)}
                                    title={`Subir ${subLabel} en Z`}
                                    className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                  >
                                    <ArrowUp className="w-2.5 h-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleNudgeLayerZ(subSlot, -1)}
                                    title={`Bajar ${subLabel} en Z`}
                                    className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                  >
                                    <ArrowDown className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    );
                  }

                  const slot = dSlot as HeadSlotId;
                  if (expr.ang === 'profile' && slot === 'farEar') return null;
                  if (!bundle.capabilities.availableHeadSlots.includes(slot)) {
                    return null;
                  }
                  const isSel = showOutlinerSelection && selectedSlot === slot;
                  const isMultiSel = showOutlinerSelection && !isSel && selectedSlots.includes(slot);
                  const ev = evaluateHeadSlot(slot, expr.yaw, expr.pitch, yawKeys, pitchKeys);
                  const changed =
                    Math.abs(ev.dx) > 0.2 ||
                    Math.abs(ev.dy) > 0.2 ||
                    Math.abs(ev.scaleX - 1) > 0.004;
                  const zOffset = profile.zOverrides?.[expr.ang]?.[slot] ?? 0;
                  const mapping = resolveOutlinerSlotMapping(slot, bundle, expr, false);
                  const node = bundle.nodes[mapping.activeNodeKey];
                  const editedInView = hasSlotStudioEdits(slot, expr.ang, profile, false, false);
                  const provTitle = node
                    ? `${node.provenanceDetail || ''}${editedInView ? ' · Editada en Estudio' : ''}`
                    : 'Sin capa asignada en esta vista (puedes vincular o subir PNG)';
                  const slotDepth = Math.min(getHierarchyDepth(slot, effectiveParentRules), 3);
                  const hasCustomParent = hasCustomParentOverride(
                    bundle.rigDefinition,
                    expr.ang,
                    slot
                  );
                  const hasViewOverride = hasViewParentOverride(
                    bundle.rigDefinition,
                    expr.ang,
                    slot
                  );
                  const customParentName = hasCustomParent
                    ? getParentShortLabel(
                        effectiveParentRules[slot]?.parentSlotId || 'root',
                        bundle.capabilities.customSlots
                      )
                    : null;

                  const slotDepthPad =
                    slotDepth >= 3
                      ? 'pl-6'
                      : slotDepth === 2
                        ? 'pl-4'
                        : slotDepth === 1
                          ? 'pl-3'
                          : 'pl-2';

                  const nestedShadows = (SEPARATED_SHADOW_MAP[slot] || []).filter((sh) =>
                    sh.slot in BODY_SLOT_META
                      ? bundle.capabilities.availableBodySlots.includes(sh.slot as BodySlotId)
                      : bundle.capabilities.availableHeadSlots.includes(sh.slot as HeadSlotId)
                  );
                  const isShadowOpen =
                    Boolean(expandedShadows[slot]) ||
                    (showOutlinerSelection && nestedShadows.some((sh) => sh.slot === selectedSlot));

                  return (
                    <div key={slot} className="space-y-0.5">
                      <div
                        title={provTitle}
                        className={`group flex items-center justify-between gap-1 ${slotDepthPad} pr-2 py-1.5 rounded text-xs transition-colors ${
                          isSel
                            ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                            : isMultiSel
                              ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                              : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                        }`}
                      >
                        <div className="flex-1 min-w-0 flex items-center gap-1">
                          {nestedShadows.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedShadows((prev) => ({
                                  ...prev,
                                  [slot]: !isShadowOpen,
                                }))
                              }
                              title="Mostrar/ocultar sombra separada"
                              aria-label="Desplegar sombra"
                              className="p-0.5 -ml-1 rounded hover:bg-slate-700/80 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
                            >
                              {isShadowOpen ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              handleSelectSlot(slot, e);
                              setInspectorTab('poses');
                            }}
                            className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span className={`truncate ${!node ? 'text-slate-500' : ''}`}>
                                {getSlotMeta(slot, bundle.capabilities.customSlots, expr.ang).label.split(' (')[0]}
                              </span>
                              {customParentName && (
                                <span
                                  title={
                                    hasViewOverride
                                      ? `Padre en ${HEAD_ANGLE_LABELS[expr.ang]}: ${customParentName}`
                                      : `Padre personalizado: ${customParentName}`
                                  }
                                  className="text-[9px] text-amber-300/85 font-mono truncate max-w-[60px] shrink-0"
                                >
                                  ↳{customParentName}
                                  {hasViewOverride ? '*' : ''}
                                </span>
                              )}
                              {node?.provenance === 'png_custom' ? (
                                <ImagePlus className="w-3 h-3 text-emerald-400 shrink-0" />
                              ) : node?.provenance === 'mirrored' ? (
                                <FlipHorizontal2 className="w-3 h-3 text-cyan-400 shrink-0" />
                              ) : node?.provenance === 'shared' ? (
                                <span
                                  title={editedInView ? 'Heredada de Shared/ · Editada en Estudio' : 'Heredada de Shared/'}
                                  className="inline-flex shrink-0"
                                >
                                  <Link2
                                    className={`w-3 h-3 ${
                                      editedInView ? 'text-amber-400' : 'text-cyan-400/90'
                                    }`}
                                  />
                                </span>
                              ) : null}
                              {nestedShadows.length > 0 && (
                                <span className="px-1 py-px rounded border border-indigo-500/35 bg-indigo-500/10 text-[9px] leading-none text-indigo-300 shrink-0">
                                  Sombra
                                </span>
                              )}
                              {(() => {
                                const tripletInfo = node
                                  ? getNodeTripletInfo(bundle.nodes, mapping.activeNodeKey)
                                  : null;
                                return tripletInfo?.hasTriplet ? (
                                  <span
                                    title={formatTripletTooltip(tripletInfo)}
                                    className="px-1 py-px rounded border border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-300 shrink-0"
                                  >
                                    C/S/L
                                  </span>
                                ) : null;
                              })()}
                            </span>
                            <span className="flex items-center gap-1 shrink-0">
                              {zOffset !== 0 && (
                                <span className="text-[10px] font-mono tabular-nums text-amber-400">
                                  Z{zOffset > 0 ? `+${zOffset}` : zOffset}
                                </span>
                              )}
                              {changed && (
                                <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                  {ev.dx !== 0 ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}` : ''}
                                  {Math.abs(ev.scaleX - 1) > 0.004
                                    ? ` · ${Math.round(ev.scaleX * 100)}%`
                                    : ''}
                                </span>
                              )}
                            </span>
                          </button>
                        </div>
                        <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleNudgeLayerZ(slot, 1)}
                            title="Subir capa en Z (más al frente)"
                            aria-label={`Subir Z de ${getSlotMeta(slot, bundle.capabilities.customSlots, expr.ang).label}`}
                            className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNudgeLayerZ(slot, -1)}
                            title="Bajar capa en Z (más atrás)"
                            aria-label={`Bajar Z de ${getSlotMeta(slot, bundle.capabilities.customSlots, expr.ang).label}`}
                            className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      {isShadowOpen &&
                        nestedShadows.map((sh) => {
                          const shSel = showOutlinerSelection && selectedSlot === sh.slot;
                          return (
                            <button
                              key={sh.slot}
                              type="button"
                              onClick={(e) => {
                                handleSelectSlot(sh.slot, e);
                                setInspectorTab('poses');
                              }}
                              className={`w-full flex items-center justify-between gap-1.5 pl-7 pr-2 py-1 rounded text-[11px] transition-colors cursor-pointer ${
                                shSel
                                  ? 'bg-indigo-600/25 text-indigo-200 border border-indigo-500/45'
                                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                              }`}
                            >
                              <span className="truncate">↳ {sh.label}</span>
                              <span className="text-[9px] font-mono text-indigo-300/80 shrink-0">
                                Sombra
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  );
                })}
                        </>
                      );
                    })()}
              </div>

              <div className="space-y-1 pt-2 border-t border-slate-800/80">
                {(() => {
                  const hasNeckBase = bundle.capabilities.availableHeadSlots.includes('neck');
                  const hasNeckShadow = bundle.capabilities.availableHeadSlots.includes('neckShadow');
                  const collarSlots: BodySlotId[] = (['neckBody', 'shirtBack'] as const).filter((s) =>
                    bundle.capabilities.availableBodySlots.includes(s)
                  );
                  const neckPartSlots: Array<HeadSlotId | BodySlotId> = [
                    ...(hasNeckBase ? (['neck'] as const) : []),
                    ...(hasNeckShadow ? (['neckShadow'] as const) : []),
                    ...collarSlots,
                  ];
                  const zOffsetNeck = hasNeckBase
                    ? profile.zOverrides?.[expr.ang]?.neck ?? 0
                    : 0;
                  const yawKeys = getHeadAxisKeys(profile, expr.ang, 'yaw');
                  const pitchKeys = getHeadAxisKeys(profile, expr.ang, 'pitch');

                  const visibleBodySlots = BODY_OUTLINER_SLOTS.filter((slot) => {
                    if (!bundle.capabilities.availableBodySlots.includes(slot)) return false;
                    // Ocultar torsoShadow del listado plano cuando su padre torso está visible (se muestra anidado)
                    if (
                      slot === 'torsoShadow' &&
                      bundle.capabilities.availableBodySlots.includes('torso')
                    ) {
                      return false;
                    }
                    return true;
                  });
                  const bodyCollapsed = Boolean(collapsedGroups.body);
                  const totalBodyCount =
                    (hasNeckBase || hasNeckShadow ? 1 : 0) +
                    (collarSlots.length > 0 ? 1 : 0) +
                    visibleBodySlots.length;

                  const isNeckShadowOpen =
                    Boolean(expandedShadows.neck) ||
                    (showOutlinerSelection && selectedSlot === 'neckShadow');
                  const neckEv = hasNeckBase
                    ? evaluateHeadSlot('neck', expr.yaw, expr.pitch, yawKeys, pitchKeys)
                    : null;
                  const neckChanged = Boolean(
                    neckEv &&
                      (Math.abs(neckEv.dx) > 0.2 ||
                        Math.abs(neckEv.dy) > 0.2 ||
                        Math.abs(neckEv.scaleX - 1) > 0.004)
                  );
                  const neckMapping = hasNeckBase
                    ? resolveOutlinerSlotMapping('neck', bundle, expr, false)
                    : null;
                  const neckNode = neckMapping ? bundle.nodes[neckMapping.activeNodeKey] : undefined;
                  const neckTripletInfo =
                    neckNode && neckMapping
                      ? getNodeTripletInfo(bundle.nodes, neckMapping.activeNodeKey)
                      : null;
                  const neckEditedInView = hasNeckBase
                    ? hasSlotStudioEdits('neck', expr.ang, profile, false, false)
                    : false;

                  const primaryCollarSlot = collarSlots[0];
                  const collarEv = primaryCollarSlot
                    ? evaluateBodySlot(
                        primaryCollarSlot,
                        expr.bodyTurn,
                        getBodyPoseKeys(profile, expr.ang)
                      )
                    : null;
                  const collarChanged = Boolean(
                    collarEv &&
                      (Math.abs(collarEv.dx) > 0.2 ||
                        Math.abs(collarEv.dy) > 0.2 ||
                        Math.abs(collarEv.scaleX - 1) > 0.004)
                  );
                  const collarMapping = primaryCollarSlot
                    ? resolveOutlinerSlotMapping(primaryCollarSlot, bundle, expr, false)
                    : null;
                  const collarNode = collarMapping
                    ? bundle.nodes[collarMapping.activeNodeKey]
                    : undefined;
                  const collarTripletInfo =
                    collarNode && collarMapping
                      ? getNodeTripletInfo(bundle.nodes, collarMapping.activeNodeKey)
                      : null;
                  const collarEditedInView = collarSlots.some((cs) =>
                    hasSlotStudioEdits(cs, expr.ang, profile, true, false)
                  );
                  const isCollarSelected = Boolean(
                    showOutlinerSelection &&
                      collarSlots.length > 0 &&
                      collarSlots.includes(selectedSlot as BodySlotId)
                  );
                  const isCollarMultiSel =
                    showOutlinerSelection &&
                    !isCollarSelected &&
                    collarSlots.some((cs) => selectedSlots.includes(cs));

                  return (
                    <>
                      <div className="w-full px-1 py-0.5 flex items-center justify-between text-[11px] font-medium text-slate-400 rounded hover:bg-slate-800/50">
                        <div className="flex items-center gap-0.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedGroups((prev) => ({ ...prev, body: !prev.body }))
                            }
                            className="p-0.5 rounded hover:bg-slate-700/60 text-slate-500 hover:text-slate-200 cursor-pointer"
                            aria-label={bodyCollapsed ? 'Desplegar cuerpo' : 'Plegar cuerpo'}
                            title={bodyCollapsed ? 'Desplegar grupo' : 'Plegar grupo'}
                          >
                            {bodyCollapsed ? (
                              <ChevronRight className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const allBodyGroupSlots: Array<HeadSlotId | BodySlotId> = [
                                ...neckPartSlots,
                                ...visibleBodySlots,
                              ];
                              if (allBodyGroupSlots.length === 0) return;
                              setEditAxis((cur) => mapAxisPreservingOrientation(cur, 'body'));
                              setSelectedSlots(allBodyGroupSlots);
                              setSelectedSlot(visibleBodySlots[0] || allBodyGroupSlots[0]);
                              setSyncBothArms(false);
                              setInspectorMode('piece');
                              setAutoRigNotice(null);
                              setInspectorTab('poses');
                            }}
                            className="flex-1 text-left px-1 py-0.5 truncate hover:text-cyan-200 cursor-pointer"
                            title="Seleccionar todas las piezas del cuerpo (cuello, torso, brazos y piernas)"
                          >
                            Cuerpo
                          </button>
                        </div>
                        {visibleBodySlots.includes('armRight') && visibleBodySlots.includes('armLeft') && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditAxis((cur) => mapAxisPreservingOrientation(cur, 'body'));
                              setSelectedSlots(['armRight', 'armLeft']);
                              setSelectedSlot('armRight');
                              setSyncBothArms(true);
                              setSyncArmsMirror(expr.ang === 'fr' || expr.ang === 'back0');
                              setInspectorMode('piece');
                              setAutoRigNotice(null);
                              setInspectorTab('poses');
                            }}
                            title="Seleccionar y editar ambos brazos a la vez (simetría automática en frontal/trasera)"
                            className={`px-1.5 py-0.5 rounded text-[9px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                              showOutlinerSelection &&
                              selectedSlots.includes('armRight') &&
                              selectedSlots.includes('armLeft')
                                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                                : 'bg-slate-800/80 border-slate-700/70 text-slate-400 hover:text-cyan-200 hover:border-cyan-500/40'
                            }`}
                          >
                            Brazos
                          </button>
                        )}
                        <span className="px-1 text-[10px] font-mono tabular-nums text-slate-500">
                          {totalBodyCount}
                        </span>
                      </div>

                      {/* Cuello (mismo patrón visual que Torso: clic edita Cuello base, flecha despliega Sombra del Cuello) */}
                      {!bodyCollapsed && (hasNeckBase || hasNeckShadow) && (
                        <div key="neck-torso-style" className="space-y-0.5">
                          {hasNeckBase ? (
                            <div
                              title={
                                neckNode
                                  ? `${neckNode.provenanceDetail || ''}${neckEditedInView ? ' · Editada en Estudio' : ''}`
                                  : 'Cuello base'
                              }
                              className={`group flex items-center justify-between gap-1 pl-2 pr-2 py-1.5 rounded text-xs transition-colors ${
                                showOutlinerSelection && selectedSlot === 'neck'
                                  ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                                  : showOutlinerSelection && selectedSlots.includes('neck')
                                    ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                                    : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <div className="flex-1 min-w-0 flex items-center gap-0.5">
                                {hasNeckShadow && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedShadows((prev) => ({
                                        ...prev,
                                        neck: !isNeckShadowOpen,
                                      }))
                                    }
                                    title="Mostrar/ocultar sombra separada"
                                    aria-label="Desplegar sombra de cuello"
                                    className="p-0.5 -ml-1 rounded hover:bg-slate-700/80 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
                                  >
                                    {isNeckShadowOpen ? (
                                      <ChevronDown className="w-3 h-3" />
                                    ) : (
                                      <ChevronRight className="w-3 h-3" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    handleSelectSlot('neck', e);
                                    setInspectorTab('poses');
                                  }}
                                  className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left cursor-pointer"
                                >
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <span className={`truncate ${!neckNode ? 'text-slate-500' : ''}`}>
                                      Cuello
                                    </span>
                                    <span
                                      title="Pertenece a los ejes de Cabeza (Yaw / Pitch). Para bajar cuello + cabeza en inclinación corporal, usa «Ajuste cervical» en Torso o Cuerpo."
                                      className="px-1 py-px rounded border border-slate-600/60 bg-slate-800/80 text-[9px] leading-none text-slate-400 shrink-0"
                                    >
                                      Cabeza
                                    </span>
                                    {neckNode?.provenance === 'shared' && (
                                      <Link2
                                        className={`w-3 h-3 shrink-0 ${
                                          neckEditedInView ? 'text-amber-400' : 'text-cyan-400/90'
                                        }`}
                                      />
                                    )}
                                    {hasNeckShadow && (
                                      <span className="px-1 py-px rounded border border-indigo-500/35 bg-indigo-500/10 text-[9px] leading-none text-indigo-300 shrink-0">
                                        Sombra
                                      </span>
                                    )}
                                    {neckTripletInfo?.hasTriplet && (
                                      <span
                                        title={formatTripletTooltip(neckTripletInfo)}
                                        className="px-1 py-px rounded border border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-300 shrink-0"
                                      >
                                        C/S/L
                                      </span>
                                    )}
                                  </span>
                                  <span className="flex items-center gap-1 shrink-0">
                                    {zOffsetNeck !== 0 && (
                                      <span className="text-[10px] font-mono tabular-nums text-amber-400">
                                        Z{zOffsetNeck > 0 ? `+${zOffsetNeck}` : zOffsetNeck}
                                      </span>
                                    )}
                                    {neckChanged && neckEv && (
                                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                        {neckEv.dx !== 0
                                          ? `${neckEv.dx > 0 ? '+' : ''}${Math.round(neckEv.dx)}`
                                          : ''}
                                        {Math.abs(neckEv.scaleX - 1) > 0.004
                                          ? ` · ${Math.round(neckEv.scaleX * 100)}%`
                                          : ''}
                                      </span>
                                    )}
                                  </span>
                                </button>
                              </div>
                              <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleNudgeLayerZ('neck', 1)}
                                  title="Subir Cuello en Z (más al frente)"
                                  aria-label="Subir Z de Cuello"
                                  className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleNudgeLayerZ('neck', -1)}
                                  title="Bajar Cuello en Z (más atrás)"
                                  aria-label="Bajar Z de Cuello"
                                  className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ) : null}

                          {hasNeckShadow && (isNeckShadowOpen || !hasNeckBase) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                handleSelectSlot('neckShadow', e);
                                setInspectorTab('poses');
                              }}
                              className={`w-full flex items-center justify-between gap-1.5 ${
                                hasNeckBase ? 'pl-7' : 'pl-2'
                              } pr-2 py-1 rounded text-[11px] transition-colors cursor-pointer ${
                                showOutlinerSelection && selectedSlot === 'neckShadow'
                                  ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                                  : showOutlinerSelection && selectedSlots.includes('neckShadow')
                                    ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <span className="truncate">
                                {hasNeckBase ? '↳ Sombra del Cuello' : 'Sombra del Cuello'}
                              </span>
                              <span className="text-[9px] font-mono text-indigo-300/80 shrink-0">
                                Sombra
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* Cuello de Camisa (unificado Frente + Trasero con subcapas desplegables) */}
                      {!bodyCollapsed && collarSlots.length > 0 && primaryCollarSlot && (() => {
                        const collarZ = profile.zOverrides?.[expr.ang]?.[primaryCollarSlot] ?? 0;
                        const isCollarOpen =
                          collarSlots.length > 1 &&
                          (Boolean(expandedFrontBackPairs.shirt_collar) ||
                            (showOutlinerSelection &&
                              collarSlots.includes(selectedSlot as BodySlotId) &&
                              selectedSlots.length === 1));
                        return (
                          <div key="shirt-collar-unified" className="space-y-0.5">
                            <div
                              title="Cuello de camisa unificado (Frente y Trasero comparten padre y ajuste de paralaje)"
                              className={`group flex items-center justify-between gap-1 pl-2 pr-2 py-1.5 rounded text-xs transition-colors ${
                                isCollarSelected
                                  ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                                  : isCollarMultiSel
                                    ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                                    : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <div className="flex-1 min-w-0 flex items-center gap-0.5">
                                {collarSlots.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedFrontBackPairs((prev) => ({
                                        ...prev,
                                        shirt_collar: !isCollarOpen,
                                      }))
                                    }
                                    title="Mostrar/ocultar subcapas Frente y Trasero"
                                    aria-label="Desplegar Cuello de Camisa"
                                    className="p-0.5 -ml-1 rounded hover:bg-slate-700/80 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
                                  >
                                    {isCollarOpen ? (
                                      <ChevronDown className="w-3 h-3" />
                                    ) : (
                                      <ChevronRight className="w-3 h-3" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                      handleSelectSlot(primaryCollarSlot, e);
                                    } else {
                                      setEditAxis((cur) => mapAxisPreservingOrientation(cur, 'body'));
                                      setSelectedSlots(collarSlots);
                                      setSelectedSlot(primaryCollarSlot);
                                      setSyncBothArms(false);
                                      setInspectorMode('piece');
                                      setAutoRigNotice(null);
                                    }
                                    setInspectorTab('poses');
                                  }}
                                  className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                                >
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <span className={`truncate ${!collarNode ? 'text-slate-500' : ''}`}>
                                      Cuello de Camisa
                                    </span>
                                    {collarNode?.provenance === 'shared' && (
                                      <Link2
                                        className={`w-3 h-3 shrink-0 ${
                                          collarEditedInView ? 'text-amber-400' : 'text-cyan-400/90'
                                        }`}
                                      />
                                    )}
                                    {collarSlots.length > 1 && (
                                      <span className="px-1 py-px rounded border border-purple-500/35 bg-purple-500/10 text-[9px] leading-none text-purple-200 shrink-0">
                                        Frente + Trasero
                                      </span>
                                    )}
                                    {collarTripletInfo?.hasTriplet && (
                                      <span
                                        title={formatTripletTooltip(collarTripletInfo)}
                                        className="px-1 py-px rounded border border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-300 shrink-0"
                                      >
                                        C/S/L
                                      </span>
                                    )}
                                  </span>
                                  <span className="flex items-center gap-1 shrink-0">
                                    {collarZ !== 0 && (
                                      <span className="text-[10px] font-mono tabular-nums text-amber-400">
                                        Z{collarZ > 0 ? `+${collarZ}` : collarZ}
                                      </span>
                                    )}
                                    {collarChanged && collarEv && (
                                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                        {collarEv.dx !== 0
                                          ? `${collarEv.dx > 0 ? '+' : ''}${Math.round(collarEv.dx)}`
                                          : ''}
                                        {Math.abs(collarEv.scaleX - 1) > 0.004
                                          ? ` · ${Math.round(collarEv.scaleX * 100)}%`
                                          : ''}
                                      </span>
                                    )}
                                  </span>
                                </button>
                              </div>
                              <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleNudgeLayerZ(primaryCollarSlot, 1)}
                                  title="Subir Cuello de Camisa en Z"
                                  className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleNudgeLayerZ(primaryCollarSlot, -1)}
                                  title="Bajar Cuello de Camisa en Z"
                                  className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            {isCollarOpen &&
                              collarSlots.map((cSlot) => {
                                const isSubSel =
                                  showOutlinerSelection &&
                                  selectedSlot === cSlot &&
                                  selectedSlots.length === 1;
                                const subEv = evaluateBodySlot(
                                  cSlot,
                                  expr.bodyTurn,
                                  getBodyPoseKeys(profile, expr.ang)
                                );
                                const subZ = profile.zOverrides?.[expr.ang]?.[cSlot] ?? 0;
                                const subMap = resolveOutlinerSlotMapping(
                                  cSlot,
                                  bundle,
                                  expr,
                                  false
                                );
                                const subNode = bundle.nodes[subMap.activeNodeKey];
                                const subTriplet = subNode
                                  ? getNodeTripletInfo(bundle.nodes, subMap.activeNodeKey)
                                  : null;
                                const subLabel = cSlot === 'neckBody' ? 'Frente' : 'Trasero';
                                return (
                                  <div
                                    key={cSlot}
                                    className={`group flex items-center justify-between gap-1 pl-7 pr-2 py-1 rounded text-[11px] transition-colors ${
                                      isSubSel
                                        ? 'bg-blue-600/25 text-blue-200 border border-blue-500/45'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        handleSelectSlot(cSlot, e);
                                        setInspectorTab('poses');
                                      }}
                                      className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                                    >
                                      <span className="flex items-center gap-1 min-w-0">
                                        <span className="truncate">↳ {subLabel}</span>
                                        {subTriplet?.hasTriplet && (
                                          <span
                                            title={formatTripletTooltip(subTriplet)}
                                            className="px-1 py-px rounded border border-cyan-500/35 bg-cyan-500/10 text-[8px] font-mono leading-none text-cyan-300 shrink-0"
                                          >
                                            C/S/L
                                          </span>
                                        )}
                                      </span>
                                      <span className="flex items-center gap-1 font-mono tabular-nums text-[9px] shrink-0">
                                        {subZ !== 0 && (
                                          <span className="text-amber-400">
                                            Z{subZ > 0 ? `+${subZ}` : subZ}
                                          </span>
                                        )}
                                        {(Math.abs(subEv.dx) > 0.2 ||
                                          Math.abs(subEv.scaleX - 1) > 0.004) && (
                                          <span className="text-slate-400">
                                            {Math.abs(subEv.dx) > 0.2
                                              ? `${subEv.dx > 0 ? '+' : ''}${Math.round(subEv.dx)}`
                                              : ''}
                                            {Math.abs(subEv.scaleX - 1) > 0.004
                                              ? ` · ${Math.round(subEv.scaleX * 100)}%`
                                              : ''}
                                          </span>
                                        )}
                                      </span>
                                    </button>
                                    <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleNudgeLayerZ(cSlot, 1)}
                                        title={`Subir ${subLabel} en Z`}
                                        className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                      >
                                        <ArrowUp className="w-2.5 h-2.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleNudgeLayerZ(cSlot, -1)}
                                        title={`Bajar ${subLabel} en Z`}
                                        className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                      >
                                        <ArrowDown className="w-2.5 h-2.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        );
                      })()}
                      {!bodyCollapsed && visibleBodySlots.map((slot) => {
                  const isSel = showOutlinerSelection && selectedSlot === slot;
                  const isMultiSel = showOutlinerSelection && !isSel && selectedSlots.includes(slot);
                  const ev = evaluateBodySlot(
                    slot,
                    expr.bodyTurn,
                    getBodyPoseKeys(profile, expr.ang)
                  );
                  const changed =
                    Math.abs(ev.dx) > 0.2 ||
                    Math.abs(ev.dy) > 0.2 ||
                    Math.abs(ev.scaleX - 1) > 0.004;
                  const mapping = resolveOutlinerSlotMapping(slot, bundle, expr, false);
                  const node = bundle.nodes[mapping.activeNodeKey];
                  const tripletInfo = node
                    ? getNodeTripletInfo(bundle.nodes, mapping.activeNodeKey)
                    : null;
                  const editedInView = hasSlotStudioEdits(slot, expr.ang, profile, true, false);
                  const bodyDepth = Math.min(getHierarchyDepth(slot, effectiveParentRules), 3);
                  const hasCustomParent = hasCustomParentOverride(
                    bundle.rigDefinition,
                    expr.ang,
                    slot
                  );
                  const hasViewOverride = hasViewParentOverride(
                    bundle.rigDefinition,
                    expr.ang,
                    slot
                  );
                  const customParentName = hasCustomParent
                    ? getParentShortLabel(
                        effectiveParentRules[slot]?.parentSlotId || 'root',
                        bundle.capabilities.customSlots
                      )
                    : null;
                  const bodyDepthPad =
                    bodyDepth >= 3
                      ? 'pl-6'
                      : bodyDepth === 2
                        ? 'pl-4'
                        : bodyDepth === 1
                          ? 'pl-3'
                          : 'pl-2';
                  const nestedShadows = (SEPARATED_SHADOW_MAP[slot] || []).filter((sh) =>
                    sh.slot in BODY_SLOT_META
                      ? bundle.capabilities.availableBodySlots.includes(sh.slot as BodySlotId)
                      : bundle.capabilities.availableHeadSlots.includes(sh.slot as HeadSlotId)
                  );
                  const isShadowOpen =
                    Boolean(expandedShadows[slot]) ||
                    (showOutlinerSelection && nestedShadows.some((sh) => sh.slot === selectedSlot));

                  const isArmNode = slot === 'armRight' || slot === 'armLeft';
                  const armSide: 'Right' | 'Left' = slot === 'armLeft' ? 'Left' : 'Right';
                  const armPosesForSide = isArmNode
                    ? filterArmPosesForView(bundle.capabilities, armSide, expr.ang)
                    : [];
                  const activeArmPoseId = isArmNode
                    ? armSide === 'Right'
                      ? expr.armR
                      : expr.armL
                    : '';
                  const isArmExpanded = isArmNode && Boolean(expandedArms[slot]);
                  const armRoleInfo = isArmNode ? getArmPerspectiveRole(expr.ang, armSide) : null;
                  const armLabel = isArmNode
                    ? armRoleInfo && armRoleInfo.role !== 'neutral'
                      ? `${armRoleInfo.label}`
                      : BODY_SLOT_META[slot].label.split(' (')[0]
                    : BODY_SLOT_META[slot].label.split(' (')[0];

                  const armAngleGroups = isArmNode
                    ? (() => {
                        const upperPool =
                          (armSide === 'Right'
                            ? bundle.capabilities.availableUpperArmsRight
                            : bundle.capabilities.availableUpperArmsLeft) || [];
                        const byUpperKey = new Map<
                          string,
                          {
                            groupKey: string;
                            label: string;
                            pass: 'Front' | 'Behind';
                            upperArmPath?: string;
                            poses: typeof armPosesForSide;
                          }
                        >();
                        const passFilter = armRoleInfo?.passFilter || null;
                        for (const u of upperPool) {
                          if (passFilter && u.pass !== passFilter) continue;
                          if (!byUpperKey.has(u.path)) {
                            byUpperKey.set(u.path, {
                              groupKey: u.path,
                              label: `${u.key} (${u.pass === 'Behind' ? 'Under' : 'Over'})`,
                              pass: u.pass,
                              upperArmPath: u.path,
                              poses: [],
                            });
                          }
                        }
                        for (const p of armPosesForSide) {
                          const foreKey = extractForearmRuleKey(p.forearmPath, p.id) || p.id;
                          const link = resolveForearmLinkRule(
                            bundle.rigDefinition,
                            expr.ang,
                            foreKey,
                            p.upperArmPath,
                            { side: armSide, armPoseId: p.id, forearmPath: p.forearmPath, label: p.label }
                          );
                          const matchedUpper = link.upperArmPath
                            ? upperPool.find((u) => u.path === link.upperArmPath)
                            : undefined;
                          const resolvedUpperPath =
                            p.isSplit
                              ? matchedUpper?.path ||
                                (link.upperArmPath && link.upperArmPath !== 'none'
                                  ? link.upperArmPath
                                  : undefined)
                              : undefined;
                          const groupKey = p.isSplit
                            ? resolvedUpperPath || `split_none_${p.pass}`
                            : `full_${p.pass}`;
                          const groupLabel = p.isSplit
                            ? matchedUpper
                              ? `${matchedUpper.key} (${matchedUpper.pass === 'Behind' ? 'Under' : 'Over'})`
                              : link.upperArmPath && link.upperArmPath !== 'none'
                                ? `${link.upperArmPath.split('/').pop()} (${p.pass === 'Behind' ? 'Under' : 'Over'})`
                                : `Sin Upper-Arm (${p.pass === 'Behind' ? 'Under' : 'Over'})`
                            : `Pieza completa (${p.pass === 'Behind' ? 'Under' : 'Over'})`;
                          const existing = byUpperKey.get(groupKey);
                          if (existing) {
                            existing.poses.push(p);
                          } else {
                            byUpperKey.set(groupKey, {
                              groupKey,
                              label: groupLabel,
                              pass: p.pass,
                              upperArmPath: resolvedUpperPath,
                              poses: [p],
                            });
                          }
                        }
                        return Array.from(byUpperKey.values());
                      })()
                    : [];

                  const bodyZOffset = profile.zOverrides?.[expr.ang]?.[slot] ?? 0;

                  return (
                    <div key={slot} className="space-y-0.5">
                      <div
                        className={`group flex items-center gap-0.5 ${bodyDepthPad} pr-2 py-1.5 rounded text-xs transition-colors ${
                          isSel
                            ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                            : isMultiSel
                              ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                              : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                        }`}
                      >
                        {(nestedShadows.length > 0 || (isArmNode && armPosesForSide.length > 0)) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isArmNode) {
                                setExpandedArms((prev) => ({
                                  ...prev,
                                  [slot]: !isArmExpanded,
                                }));
                              } else {
                                setExpandedShadows((prev) => ({
                                  ...prev,
                                  [slot]: !isShadowOpen,
                                }));
                              }
                            }}
                            title={
                              isArmNode
                                ? 'Desplegar ángulos de Brazo Superior y poses de Antebrazo'
                                : 'Mostrar/ocultar sombra separada'
                            }
                            aria-label={isArmNode ? 'Desplegar brazo' : 'Desplegar sombra'}
                            className="p-0.5 -ml-1 rounded hover:bg-slate-700/80 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
                          >
                            {(isArmNode ? isArmExpanded : isShadowOpen) ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            handleSelectSlot(slot, e);
                            if (isArmNode) setArmEditTarget('upper');
                            setInspectorTab('poses');
                          }}
                          title={
                            node
                              ? `${node.provenanceDetail || 'Base Compartida'}${editedInView ? ' · Editada en Estudio' : ''}`
                              : 'Capa compartida de cuerpo'
                          }
                          className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate">{armLabel}</span>
                            {isArmNode && armPosesForSide.length > 0 && (
                              <span className="text-[9px] font-mono text-slate-500 shrink-0">
                                {armPosesForSide.length}
                              </span>
                            )}
                            {customParentName && (
                              <span
                                title={
                                  hasViewOverride
                                    ? `Padre en ${HEAD_ANGLE_LABELS[expr.ang]}: ${customParentName}`
                                    : `Padre personalizado: ${customParentName}`
                                }
                                className="text-[9px] text-amber-300/85 font-mono truncate max-w-[64px] shrink-0"
                              >
                                ↳{customParentName}
                                {hasViewOverride ? '*' : ''}
                              </span>
                            )}
                            {node?.provenance === 'png_custom' ? (
                              <ImagePlus className="w-3 h-3 text-emerald-400 shrink-0" />
                            ) : node?.provenance === 'shared' ? (
                              <span
                                title={editedInView ? 'Heredada de Shared/ · Editada en Estudio' : 'Heredada de Shared/'}
                                className="inline-flex shrink-0"
                              >
                                <Link2
                                  className={`w-3 h-3 ${
                                    editedInView ? 'text-amber-400' : 'text-cyan-400/90'
                                  }`}
                                />
                              </span>
                            ) : null}
                            {nestedShadows.length > 0 && (
                              <span className="px-1 py-px rounded border border-indigo-500/35 bg-indigo-500/10 text-[9px] leading-none text-indigo-300 shrink-0">
                                Sombra
                              </span>
                            )}
                            {tripletInfo?.hasTriplet && (
                              <span
                                title={formatTripletTooltip(tripletInfo)}
                                className="px-1 py-px rounded border border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-300 shrink-0"
                              >
                                C/S/L
                              </span>
                            )}
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            {bodyZOffset !== 0 && (
                              <span className="text-[10px] font-mono tabular-nums text-amber-400">
                                Z{bodyZOffset > 0 ? `+${bodyZOffset}` : bodyZOffset}
                              </span>
                            )}
                            {changed && (
                              <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                {ev.dx !== 0 ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}` : ''}
                                {Math.abs(ev.scaleX - 1) > 0.004
                                  ? ` · ${Math.round(ev.scaleX * 100)}%`
                                  : ''}
                              </span>
                            )}
                          </span>
                        </button>
                        <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleHideSlot(slot)}
                            title={
                              isSlotHiddenInPreview(hiddenSlots, slot)
                                ? 'Mostrar capa en vista previa'
                                : 'Ocultar capa temporalmente'
                            }
                            aria-label={
                              isSlotHiddenInPreview(hiddenSlots, slot)
                                ? `Mostrar ${armLabel}`
                                : `Ocultar ${armLabel}`
                            }
                            className={`p-0.5 rounded hover:bg-slate-700 cursor-pointer ${
                              isSlotHiddenInPreview(hiddenSlots, slot)
                                ? 'text-cyan-300 opacity-100'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {isSlotHiddenInPreview(hiddenSlots, slot) ? (
                              <EyeOff className="w-3 h-3" />
                            ) : (
                              <Eye className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNudgeLayerZ(slot, 1)}
                            title="Subir capa en Z (más al frente)"
                            aria-label={`Subir Z de ${armLabel}`}
                            className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNudgeLayerZ(slot, -1)}
                            title="Bajar capa en Z (más atrás)"
                            aria-label={`Bajar Z de ${armLabel}`}
                            className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Hierarchical Arm Tree: Upper-Arm angles -> Forearm poses + inline Anteb. ↑ / Sup. ↑ toggle */}
                      {isArmExpanded && armAngleGroups.length > 0 && (
                        <div className="pl-3 space-y-1 pt-0.5 pb-1 border-l border-slate-800/90 ml-2.5">
                          {armAngleGroups.map((grp) => {
                            const angleStateKey = `${slot}:${grp.groupKey}`;
                            const isAngleOpen =
                              expandedUpperAngles[angleStateKey] ??
                              (grp.poses.some((p) => p.id === activeArmPoseId) ||
                                armAngleGroups.length <= 2);
                            const isUpperGroupSelected =
                              isSel &&
                              armEditTarget === 'upper' &&
                              grp.poses.some((p) => p.id === activeArmPoseId);
                            return (
                              <div key={grp.groupKey} className="space-y-0.5">
                                <div
                                  className={`flex items-center justify-between gap-1 px-1 py-1 rounded text-[10px] font-medium transition-colors ${
                                    isUpperGroupSelected
                                      ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                                      : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedUpperAngles((prev) => ({
                                        ...prev,
                                        [angleStateKey]: !isAngleOpen,
                                      }))
                                    }
                                    title="Desplegar o plegar antebrazos de este ángulo"
                                    className="p-0.5 rounded hover:bg-slate-700/70 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
                                  >
                                    {isAngleOpen ? (
                                      <ChevronDown className="w-2.5 h-2.5" />
                                    ) : (
                                      <ChevronRight className="w-2.5 h-2.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectSlot(slot);
                                      if (
                                        grp.poses.length > 0 &&
                                        !grp.poses.some((p) => p.id === activeArmPoseId)
                                      ) {
                                        updateExpr(
                                          armSide === 'Right'
                                            ? { armR: grp.poses[0].id as ArmPoseCode }
                                            : { armL: grp.poses[0].id as ArmPoseCode }
                                        );
                                      }
                                      setArmEditTarget('upper');
                                      setInspectorTab('poses');
                                    }}
                                    title="Seleccionar solo este ángulo de Brazo Superior (sin abrir antebrazo)"
                                    className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                                  >
                                    <span className="truncate">{grp.label}</span>
                                    <span className="text-[9px] font-mono text-slate-500 shrink-0">
                                      {grp.poses.length}
                                    </span>
                                  </button>
                                </div>
                                {isAngleOpen && (
                                  <div className="pl-3 space-y-0.5">
                                    {grp.poses.map((pose) => {
                                      const isActivePose = pose.id === activeArmPoseId;
                                      const poseRuleKey = getArmPoseRuleKey(armSide, pose.id);
                                      const foreKey =
                                        extractForearmRuleKey(pose.forearmPath, pose.id) || pose.id;
                                      const linkRule = pose.isSplit
                                        ? resolveForearmLinkRule(
                                            bundle.rigDefinition,
                                            expr.ang,
                                            foreKey,
                                            pose.upperArmPath,
                                            {
                                              side: armSide,
                                              armPoseId: pose.id,
                                              forearmPath: pose.forearmPath,
                                              label: pose.label,
                                            }
                                          )
                                        : null;
                                      const isForearmOver =
                                        linkRule?.elbowOrder === 'forearm_over_upper';
                                      return (
                                        <div
                                          key={pose.id}
                                          className={`flex items-center justify-between gap-1 pl-1.5 pr-1 py-1 rounded text-[10px] transition-colors ${
                                            isActivePose
                                              ? 'bg-cyan-600/20 text-cyan-200 border border-cyan-500/40'
                                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                                          }`}
                                        >
                                          <button
                                            type="button"
                                            onClick={() => {
                                              handleSelectSlot(slot);
                                              updateExpr(
                                                armSide === 'Right'
                                                  ? { armR: pose.id as ArmPoseCode }
                                                  : { armL: pose.id as ArmPoseCode }
                                              );
                                              setArmEditTarget(pose.isSplit ? 'forearm' : 'upper');
                                              setInspectorTab('poses');
                                            }}
                                            title={
                                              pose.isSplit
                                                ? 'Activar y editar posición exacta de este Forearm (Hijo)'
                                                : 'Activar esta pose de 1 pieza'
                                            }
                                            className="flex-1 min-w-0 text-left truncate cursor-pointer"
                                          >
                                            ↳ {formatArmPoseLabelClean(pose)}
                                          </button>
                                          {pose.isSplit && linkRule && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                const cfg = bundle.rigDefinition.armRigConfig || {};
                                                const nextForearmLinks = {
                                                  ...(cfg.forearmLinks || {}),
                                                };
                                                const existing = nextForearmLinks[poseRuleKey] || {
                                                  upperArmPath: linkRule.upperArmPath,
                                                  elbowOrder: linkRule.elbowOrder,
                                                };
                                                nextForearmLinks[poseRuleKey] = {
                                                  ...existing,
                                                  elbowOrder: isForearmOver
                                                    ? 'upper_over_forearm'
                                                    : 'forearm_over_upper',
                                                };
                                                handleUpdateArmConfig({
                                                  ...cfg,
                                                  forearmLinks: nextForearmLinks,
                                                });
                                              }}
                                              title={
                                                isForearmOver
                                                  ? 'Antebrazo encima del brazo superior (clic para invertir, guardado por pose)'
                                                  : 'Brazo superior encima del antebrazo (clic para invertir, guardado por pose)'
                                              }
                                              className={`px-1 py-px rounded font-mono text-[9px] leading-none border cursor-pointer shrink-0 transition-colors ${
                                                isForearmOver
                                                  ? 'bg-blue-600/25 border-blue-500/45 text-blue-200 hover:bg-blue-600/40'
                                                  : 'bg-amber-600/25 border-amber-500/45 text-amber-200 hover:bg-amber-600/40'
                                              }`}
                                            >
                                              {isForearmOver ? 'Anteb. ↑' : 'Sup. ↑'}
                                            </button>
                                          )}
                                          {pose.id.startsWith('custom_arm:') && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handleDeleteCustomArmCombination(pose.id, armSide);
                                              }}
                                              title="Eliminar combinación personalizada"
                                              className="p-0.5 rounded text-slate-500 hover:text-red-300 cursor-pointer shrink-0"
                                            >
                                              <Trash2 className="w-2.5 h-2.5" />
                                            </button>
                                          )}
                                        </div>
                                      );
                                    })}
                                    {grp.upperArmPath && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setAddArmComboContext({
                                            side: armSide,
                                            pass: grp.pass,
                                            upperArmPath: grp.upperArmPath!,
                                            upperAngleLabel: grp.label,
                                          })
                                        }
                                        className="w-full flex items-center gap-1 px-1.5 py-1 rounded text-[10px] text-blue-300/90 hover:text-blue-200 hover:bg-blue-600/15 border border-dashed border-slate-700/80 cursor-pointer"
                                        title="Combinar este Upper-Arm con otro Forearm del PSD o subir un PNG"
                                      >
                                        <Plus className="w-3 h-3 shrink-0" />
                                        <span>Añadir</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {isShadowOpen &&
                        nestedShadows.map((sh) => {
                          const shSel = showOutlinerSelection && selectedSlot === sh.slot;
                          return (
                            <button
                              key={sh.slot}
                              type="button"
                              onClick={(e) => {
                                handleSelectSlot(sh.slot, e);
                                setInspectorTab('poses');
                              }}
                              className={`w-full flex items-center justify-between gap-1.5 pl-7 pr-2 py-1 rounded text-[11px] transition-colors cursor-pointer ${
                                shSel
                                  ? 'bg-indigo-600/25 text-indigo-200 border border-indigo-500/45'
                                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                              }`}
                            >
                              <span className="truncate">↳ {sh.label}</span>
                              <span className="text-[9px] font-mono text-indigo-300/80 shrink-0">
                                Sombra
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  );
                })}
                    </>
                  );
                })()}
              </div>

              {(() => {
                const visibleSecondary = SECONDARY_OUTLINER_SLOTS.filter((slot) => {
                  const isBodySlot = slot in BODY_SLOT_META;
                  const present = isBodySlot
                    ? bundle.capabilities.availableBodySlots.includes(slot as BodySlotId)
                    : bundle.capabilities.availableHeadSlots.includes(slot as HeadSlotId);
                  if (!present) return false;
                  // Ocultar sombras ya mostradas dentro del grupo Cuello o debajo de su componente dueño
                  if (
                    slot === 'neckShadow' &&
                    (bundle.capabilities.availableHeadSlots.includes('neck') ||
                      bundle.capabilities.availableBodySlots.includes('neckBody'))
                  ) {
                    return false;
                  }
                  if (
                    slot === 'foreheadShadow' &&
                    bundle.capabilities.availableHeadSlots.includes('headBase')
                  ) {
                    return false;
                  }
                  return true;
                });
                if (visibleSecondary.length === 0) return null;
                const secondaryCollapsed = Boolean(collapsedGroups.secondary);
                const yawKeys = getHeadAxisKeys(profile, expr.ang, 'yaw');
                const pitchKeys = getHeadAxisKeys(profile, expr.ang, 'pitch');
                return (
                  <div className="space-y-1 pt-2 border-t border-slate-800/80">
                    <div className="w-full px-1 py-0.5 flex items-center justify-between text-[11px] font-medium text-slate-400 rounded hover:bg-slate-800/50">
                      <div className="flex items-center gap-0.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedGroups((prev) => ({ ...prev, secondary: !prev.secondary }))
                          }
                          className="p-0.5 rounded hover:bg-slate-700/60 text-slate-500 hover:text-slate-200 cursor-pointer"
                          aria-label={secondaryCollapsed ? 'Desplegar secundarios y reacciones' : 'Plegar secundarios y reacciones'}
                          title={secondaryCollapsed ? 'Desplegar grupo' : 'Plegar grupo'}
                        >
                          {secondaryCollapsed ? (
                            <ChevronRight className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (visibleSecondary.length === 0) return;
                            const hasBody = visibleSecondary.some((s) => s in BODY_SLOT_META);
                            setEditAxis((cur) =>
                              mapAxisPreservingOrientation(cur, hasBody && (cur === 'body' || cur === 'bodyPitch') ? 'body' : 'head')
                            );
                            setSelectedSlots(visibleSecondary);
                            setSelectedSlot(visibleSecondary[0]);
                            setInspectorMode('piece');
                            setAutoRigNotice(null);
                            setInspectorTab('poses');
                          }}
                          className="flex-1 text-left px-1 py-0.5 truncate hover:text-cyan-200 cursor-pointer"
                          title="Seleccionar todas las piezas de secundarios y reacciones"
                        >
                          Secundarios y Reacciones
                        </button>
                      </div>
                      <span className="px-1 text-[10px] font-mono tabular-nums text-slate-500">
                        {visibleSecondary.length}
                      </span>
                    </div>
                    {!secondaryCollapsed &&
                      visibleSecondary.map((slot) => {
                        const isSel = showOutlinerSelection && selectedSlot === slot;
                        const isMultiSel = showOutlinerSelection && !isSel && selectedSlots.includes(slot);
                        const isBodySlot = slot in BODY_SLOT_META;
                        const ev = isBodySlot
                          ? evaluateBodySlot(
                              slot as BodySlotId,
                              expr.bodyTurn,
                              getBodyPoseKeys(profile, expr.ang)
                            )
                          : evaluateHeadSlot(
                              slot as HeadSlotId,
                              expr.yaw,
                              expr.pitch,
                              yawKeys,
                              pitchKeys
                            );
                        const changed =
                          Math.abs(ev.dx) > 0.2 ||
                          Math.abs(ev.dy) > 0.2 ||
                          Math.abs(ev.scaleX - 1) > 0.004;
                        const mapping = resolveOutlinerSlotMapping(slot, bundle, expr, false);
                        const node = bundle.nodes[mapping.activeNodeKey];
                        const tripletInfo = node
                          ? getNodeTripletInfo(bundle.nodes, mapping.activeNodeKey)
                          : null;
                        const editedInView = hasSlotStudioEdits(
                          slot,
                          expr.ang,
                          profile,
                          isBodySlot,
                          false
                        );
                        const secDepth = Math.min(getHierarchyDepth(slot, effectiveParentRules), 3);
                        const secDepthPad =
                          secDepth >= 3
                            ? 'pl-6'
                            : secDepth === 2
                              ? 'pl-4'
                              : secDepth === 1
                                ? 'pl-3'
                                : 'pl-2';
                        const hasCustomParent = hasCustomParentOverride(
                          bundle.rigDefinition,
                          expr.ang,
                          slot
                        );
                        const hasViewOverride = hasViewParentOverride(
                          bundle.rigDefinition,
                          expr.ang,
                          slot
                        );
                        const customParentName = hasCustomParent
                          ? getParentShortLabel(
                              effectiveParentRules[slot]?.parentSlotId || 'root',
                              bundle.capabilities.customSlots
                            )
                          : null;
                        const secZOffset = profile.zOverrides?.[expr.ang]?.[slot] ?? 0;
                        return (
                          <div
                            key={slot}
                            title={
                              node
                                ? `${node.provenanceDetail || ''}${editedInView ? ' · Editada en Estudio' : ''}`
                                : 'Capa opcional / reacción'
                            }
                            className={`group flex items-center justify-between gap-1 ${secDepthPad} pr-2 py-1 rounded text-xs transition-colors ${
                              isSel
                                ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                                : isMultiSel
                                  ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                                  : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                handleSelectSlot(slot, e);
                                setInspectorTab('poses');
                              }}
                              className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left cursor-pointer"
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span className="truncate">
                                  {getSlotMeta(slot, bundle.capabilities.customSlots, expr.ang).label.split(' (')[0]}
                                </span>
                                {customParentName && (
                                  <span
                                    title={
                                      hasViewOverride
                                        ? `Padre en ${HEAD_ANGLE_LABELS[expr.ang]}: ${customParentName}`
                                        : `Padre personalizado: ${customParentName}`
                                    }
                                    className="text-[9px] text-amber-300/85 font-mono truncate max-w-[60px] shrink-0"
                                  >
                                    ↳{customParentName}
                                    {hasViewOverride ? '*' : ''}
                                  </span>
                                )}
                                {node?.provenance === 'png_custom' ? (
                                  <ImagePlus className="w-3 h-3 text-emerald-400 shrink-0" />
                                ) : node?.provenance === 'shared' ? (
                                  <span
                                    title={editedInView ? 'Heredada de Shared/ · Editada en Estudio' : 'Heredada de Shared/'}
                                    className="inline-flex shrink-0"
                                  >
                                    <Link2
                                      className={`w-3 h-3 ${
                                        editedInView ? 'text-amber-400' : 'text-cyan-400/90'
                                      }`}
                                    />
                                  </span>
                                ) : null}
                                {tripletInfo?.hasTriplet && (
                                  <span
                                    title={formatTripletTooltip(tripletInfo)}
                                    className="px-1 py-px rounded border border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-300 shrink-0"
                                  >
                                    C/S/L
                                  </span>
                                )}
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                {secZOffset !== 0 && (
                                  <span className="text-[10px] font-mono tabular-nums text-amber-400">
                                    Z{secZOffset > 0 ? `+${secZOffset}` : secZOffset}
                                  </span>
                                )}
                                {changed && (
                                  <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                    {ev.dx !== 0 ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}` : ''}
                                    {Math.abs(ev.scaleX - 1) > 0.004
                                      ? ` · ${Math.round(ev.scaleX * 100)}%`
                                      : ''}
                                  </span>
                                )}
                              </span>
                            </button>
                            <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleNudgeLayerZ(slot, 1)}
                                title="Subir capa en Z (más al frente)"
                                className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleNudgeLayerZ(slot, -1)}
                                title="Bajar capa en Z (más atrás)"
                                className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                );
              })()}

              {bundle.capabilities.customSlots.some(
                (cs) => cs.views === 'all' || cs.views.includes(expr.ang)
              ) && (
                <div className="space-y-1 pt-2 border-t border-slate-800/80">
                  {(() => {
                    const visibleCustomSlots = bundle.capabilities.customSlots.filter(
                      (cs) => cs.views === 'all' || cs.views.includes(expr.ang)
                    );
                    const visibleCustomIds = new Set(visibleCustomSlots.map((c) => c.id));
                    const customFrontPairs = new Map<string, FrontBackPairInfo>();
                    const customHiddenBackIds = new Set<string>();
                    for (const pair of frontBackPairs) {
                      if (
                        pair.isCustom &&
                        visibleCustomIds.has(pair.frontSlot) &&
                        visibleCustomIds.has(pair.backSlot)
                      ) {
                        customFrontPairs.set(pair.frontSlot, pair);
                        customHiddenBackIds.add(pair.backSlot);
                      }
                    }
                    const customCollapsed = Boolean(collapsedGroups.custom);
                    return (
                      <>
                        <div className="w-full px-1 py-0.5 flex items-center justify-between text-[11px] font-medium text-amber-300/90 rounded hover:bg-slate-800/50">
                          <div className="flex items-center gap-0.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedGroups((prev) => ({ ...prev, custom: !prev.custom }))
                              }
                              className="p-0.5 rounded hover:bg-slate-700/60 text-amber-400/70 hover:text-amber-200 cursor-pointer"
                              aria-label={customCollapsed ? 'Desplegar slots personalizados' : 'Plegar slots personalizados'}
                              title={customCollapsed ? 'Desplegar grupo' : 'Plegar grupo'}
                            >
                              {customCollapsed ? (
                                <ChevronRight className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (visibleCustomSlots.length === 0) return;
                                const ids = visibleCustomSlots.map((c) => c.id);
                                const firstAxis = visibleCustomSlots[0].axisGroup;
                                setEditAxis((cur) =>
                                  mapAxisPreservingOrientation(cur, firstAxis === 'body' ? 'body' : 'head')
                                );
                                setSelectedSlots(ids);
                                setSelectedSlot(ids[0]);
                                setInspectorMode('piece');
                                setAutoRigNotice(null);
                                setInspectorTab('poses');
                              }}
                              className="flex-1 text-left px-1 py-0.5 truncate hover:text-amber-200 cursor-pointer"
                              title="Seleccionar todos los slots personalizados visibles"
                            >
                              Slots Personalizados
                            </button>
                          </div>
                          <span className="px-1 text-[10px] font-mono tabular-nums text-amber-400/70">
                            {visibleCustomSlots.length}
                          </span>
                        </div>
                        {!customCollapsed && visibleCustomSlots.map((cs) => {
                      if (customHiddenBackIds.has(cs.id)) return null;
                      const pairedCustom = customFrontPairs.get(cs.id) || null;
                      const customBackDef = pairedCustom
                        ? visibleCustomSlots.find((c) => c.id === pairedCustom.backSlot) || null
                        : null;
                      const isSel = showOutlinerSelection && selectedSlot === cs.id;
                      const isMultiSel = showOutlinerSelection && !isSel && selectedSlots.includes(cs.id);
                      const ev =
                        cs.axisGroup === 'body'
                          ? evaluateCustomBodySlot(
                              cs.id,
                              expr.bodyTurn,
                              getBodyPoseKeys(profile, expr.ang).custom,
                              cs.defaultPivot9
                            )
                          : evaluateCustomHeadSlot(
                              cs.id,
                              expr.yaw,
                              expr.pitch,
                              getHeadAxisKeys(profile, expr.ang, 'yaw').custom,
                              getHeadAxisKeys(profile, expr.ang, 'pitch').custom,
                              cs.defaultPivot9
                            );
                      const changed =
                        Math.abs(ev.dx) > 0.2 ||
                        Math.abs(ev.dy) > 0.2 ||
                        Math.abs(ev.scaleX - 1) > 0.004;
                      const customZOffset = profile.zOverrides?.[expr.ang]?.[cs.id] ?? 0;
                      const mapping = resolveOutlinerSlotMapping(cs.id, bundle, expr, true);
                      const node = bundle.nodes[mapping.activeNodeKey];
                      const editedInView = hasSlotStudioEdits(
                        cs.id,
                        expr.ang,
                        profile,
                        cs.axisGroup === 'body',
                        true
                      );
                      const customDepth = Math.min(
                        getHierarchyDepth(cs.id, effectiveParentRules),
                        3
                      );
                      const customDepthPad =
                        customDepth >= 3
                          ? 'pl-6'
                          : customDepth === 2
                            ? 'pl-4'
                            : customDepth === 1
                              ? 'pl-3'
                              : 'pl-2';
                      const hasViewOverride = hasViewParentOverride(
                        bundle.rigDefinition,
                        expr.ang,
                        cs.id
                      );
                      const customParentName = getParentShortLabel(
                        effectiveParentRules[cs.id]?.parentSlotId || cs.parentSlotId || 'root',
                        bundle.capabilities.customSlots
                      );

                      if (pairedCustom && customBackDef) {
                        const pairMembers = [pairedCustom.frontSlot, pairedCustom.backSlot];
                        const isPairSel =
                          showOutlinerSelection &&
                          (activeFrontBackPair?.pairId === pairedCustom.pairId ||
                            selectedSlot === pairedCustom.frontSlot);
                        const isPairMulti =
                          showOutlinerSelection &&
                          !isPairSel &&
                          pairMembers.some((s) => selectedSlots.includes(s));
                        const isPairOpen =
                          Boolean(expandedFrontBackPairs[pairedCustom.pairId]) ||
                          (showOutlinerSelection &&
                            pairMembers.includes(selectedSlot) &&
                            selectedSlots.length === 1);
                        return (
                          <div key={pairedCustom.pairId} className="space-y-0.5">
                            <div
                              title={`${pairedCustom.label} (par Frente + Trasero detectado automáticamente)`}
                              className={`group flex items-center justify-between gap-1 ${customDepthPad} pr-2 py-1.5 rounded text-xs transition-colors ${
                                isPairSel
                                  ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                                  : isPairMulti
                                    ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                                    : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <div className="flex-1 min-w-0 flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedFrontBackPairs((prev) => ({
                                      ...prev,
                                      [pairedCustom.pairId]: !isPairOpen,
                                    }))
                                  }
                                  title="Mostrar/ocultar subcapas Frente y Trasero"
                                  className="p-0.5 -ml-1 rounded hover:bg-slate-700/80 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
                                >
                                  {isPairOpen ? (
                                    <ChevronDown className="w-3 h-3" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                      handleSelectSlot(pairedCustom.frontSlot, e);
                                    } else {
                                      setEditAxis((cur) =>
                                        mapAxisPreservingOrientation(cur, cs.axisGroup === 'body' ? 'body' : 'head')
                                      );
                                      setSelectedSlots(pairMembers);
                                      setSelectedSlot(pairedCustom.frontSlot);
                                      setInspectorMode('piece');
                                      setAutoRigNotice(null);
                                    }
                                    setInspectorTab('poses');
                                  }}
                                  className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                                >
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <span className="truncate">{pairedCustom.label}</span>
                                    <span
                                      title={
                                        hasViewOverride
                                          ? `Adjunto en ${HEAD_ANGLE_LABELS[expr.ang]} a: ${customParentName}`
                                          : `Adjunto a: ${customParentName}`
                                      }
                                      className="text-[9px] text-amber-300/85 font-mono truncate max-w-[56px] shrink-0"
                                    >
                                      ↳{customParentName}
                                      {hasViewOverride ? '*' : ''}
                                    </span>
                                    <span className="px-1 py-px rounded border border-purple-500/35 bg-purple-500/10 text-[9px] leading-none text-purple-200 shrink-0">
                                      {pairedCustom.middleSlots.length > 0
                                        ? 'Frente + Medio + Trasero'
                                        : 'Frente + Trasero'}
                                    </span>
                                  </span>
                                  <span className="flex items-center gap-1 shrink-0">
                                    {customZOffset !== 0 && (
                                      <span className="text-[10px] font-mono tabular-nums text-amber-400">
                                        Z{customZOffset > 0 ? `+${customZOffset}` : customZOffset}
                                      </span>
                                    )}
                                    {changed && (
                                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                        {ev.dx !== 0
                                          ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}`
                                          : ''}
                                        {Math.abs(ev.scaleX - 1) > 0.004
                                          ? ` · ${Math.round(ev.scaleX * 100)}%`
                                          : ''}
                                      </span>
                                    )}
                                  </span>
                                </button>
                              </div>
                              <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleNudgeLayerZ(cs.id, 1)}
                                  title="Subir Frente en Z"
                                  className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleNudgeLayerZ(cs.id, -1)}
                                  title="Bajar Frente en Z"
                                  className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                            {isPairOpen &&
                              [
                                { def: cs, roleLbl: 'Frente' },
                                { def: customBackDef, roleLbl: 'Trasero' },
                              ].map(({ def, roleLbl }) => {
                                const isSubSel =
                                  showOutlinerSelection &&
                                  selectedSlot === def.id &&
                                  selectedSlots.length === 1;
                                const subEv =
                                  def.axisGroup === 'body'
                                    ? evaluateCustomBodySlot(
                                        def.id,
                                        expr.bodyTurn,
                                        getBodyPoseKeys(profile, expr.ang).custom,
                                        def.defaultPivot9
                                      )
                                    : evaluateCustomHeadSlot(
                                        def.id,
                                        expr.yaw,
                                        expr.pitch,
                                        getHeadAxisKeys(profile, expr.ang, 'yaw').custom,
                                        getHeadAxisKeys(profile, expr.ang, 'pitch').custom,
                                        def.defaultPivot9
                                      );
                                const subZ = profile.zOverrides?.[expr.ang]?.[def.id] ?? 0;
                                const subMap = resolveOutlinerSlotMapping(
                                  def.id,
                                  bundle,
                                  expr,
                                  true
                                );
                                const subNode = bundle.nodes[subMap.activeNodeKey];
                                const subTriplet = subNode
                                  ? getNodeTripletInfo(bundle.nodes, subMap.activeNodeKey)
                                  : null;
                                return (
                                  <div
                                    key={def.id}
                                    className={`group flex items-center justify-between gap-1 pl-7 pr-2 py-1 rounded text-[11px] transition-colors ${
                                      isSubSel
                                        ? 'bg-blue-600/25 text-blue-200 border border-blue-500/45'
                                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        handleSelectSlot(def.id, e);
                                        setInspectorTab('poses');
                                      }}
                                      className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                                    >
                                      <span className="flex items-center gap-1 min-w-0">
                                        <span className="truncate">
                                          ↳ {roleLbl} ({def.label})
                                        </span>
                                        {subTriplet?.hasTriplet && (
                                          <span
                                            title={formatTripletTooltip(subTriplet)}
                                            className="px-1 py-px rounded border border-cyan-500/35 bg-cyan-500/10 text-[8px] font-mono leading-none text-cyan-300 shrink-0"
                                          >
                                            C/S/L
                                          </span>
                                        )}
                                      </span>
                                      <span className="flex items-center gap-1 font-mono tabular-nums text-[9px] shrink-0">
                                        {subZ !== 0 && (
                                          <span className="text-amber-400">
                                            Z{subZ > 0 ? `+${subZ}` : subZ}
                                          </span>
                                        )}
                                        {(Math.abs(subEv.dx) > 0.2 ||
                                          Math.abs(subEv.scaleX - 1) > 0.004) && (
                                          <span className="text-slate-400">
                                            {Math.abs(subEv.dx) > 0.2
                                              ? `${subEv.dx > 0 ? '+' : ''}${Math.round(subEv.dx)}`
                                              : ''}
                                            {Math.abs(subEv.scaleX - 1) > 0.004
                                              ? ` · ${Math.round(subEv.scaleX * 100)}%`
                                              : ''}
                                          </span>
                                        )}
                                      </span>
                                    </button>
                                    <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleNudgeLayerZ(def.id, 1)}
                                        title={`Subir ${roleLbl} en Z`}
                                        className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                      >
                                        <ArrowUp className="w-2.5 h-2.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleNudgeLayerZ(def.id, -1)}
                                        title={`Bajar ${roleLbl} en Z`}
                                        className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                                      >
                                        <ArrowDown className="w-2.5 h-2.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        );
                      }

                      return (
                        <div
                          key={cs.id}
                          className={`group flex items-center justify-between gap-1 ${customDepthPad} pr-2 py-1.5 rounded text-xs transition-colors ${
                            isSel
                              ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                              : isMultiSel
                                ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                                : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              handleSelectSlot(cs.id, e);
                              setInspectorTab('poses');
                            }}
                            className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{cs.label}</span>
                              <span
                                title={
                                  hasViewOverride
                                    ? `Adjunto en ${HEAD_ANGLE_LABELS[expr.ang]} a: ${customParentName}`
                                    : `Adjunto a: ${customParentName}`
                                }
                                className="text-[9px] text-amber-300/85 font-mono truncate max-w-[60px] shrink-0"
                              >
                                ↳{customParentName}
                                {hasViewOverride ? '*' : ''}
                              </span>
                              {node?.provenance === 'png_custom' ? (
                                <ImagePlus className="w-3 h-3 text-emerald-400 shrink-0" />
                              ) : node?.provenance === 'shared' ? (
                                <span
                                  title={editedInView ? 'Heredada de Shared/ · Editada en Estudio' : 'Heredada de Shared/'}
                                  className="inline-flex shrink-0"
                                >
                                  <Link2
                                    className={`w-3 h-3 ${
                                      editedInView ? 'text-amber-400' : 'text-cyan-400/90'
                                    }`}
                                  />
                                </span>
                              ) : editedInView ? (
                                <Link2 className="w-3 h-3 text-amber-400 shrink-0" />
                              ) : null}
                              {(() => {
                                const tripletInfo = node
                                  ? getNodeTripletInfo(bundle.nodes, mapping.activeNodeKey)
                                  : null;
                                return tripletInfo?.hasTriplet ? (
                                  <span
                                    title={formatTripletTooltip(tripletInfo)}
                                    className="px-1 py-px rounded border border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-300 shrink-0"
                                  >
                                    C/S/L
                                  </span>
                                ) : null;
                              })()}
                            </span>
                            <span className="flex items-center gap-1 shrink-0">
                              {customZOffset !== 0 && (
                                <span className="text-[10px] font-mono tabular-nums text-amber-400">
                                  Z{customZOffset > 0 ? `+${customZOffset}` : customZOffset}
                                </span>
                              )}
                              {changed && (
                                <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                  {ev.dx !== 0 ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}` : ''}
                                  {Math.abs(ev.scaleX - 1) > 0.004
                                    ? ` · ${Math.round(ev.scaleX * 100)}%`
                                    : ''}
                                </span>
                              )}
                            </span>
                          </button>
                          <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleNudgeLayerZ(cs.id, 1)}
                              title="Subir capa en Z (más al frente)"
                              className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleNudgeLayerZ(cs.id, -1)}
                              title="Bajar capa en Z (más atrás)"
                              className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                      </>
                    );
                  })()}
                </div>
              )}
                  </div>
                  )}
                </div>
              </>
            )}
          </aside>

          {/* Center Viewport Stage */}
          <main
            className={`${
              mobilePanel === 'canvas'
                ? 'flex flex-1'
                : mobileSheetExpanded
                  ? 'hidden'
                  : 'flex h-[38dvh] shrink-0'
            } lg:flex lg:flex-1 lg:h-auto order-1 lg:order-2 flex-col min-w-0 min-h-0 bg-[#0F172A]`}
          >
            {sceneGestureSession && (
              <div className="px-4 py-2 border-b border-blue-500/40 bg-blue-950/45 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100 truncate">
                    Actuación de Escena: {sceneGestureSession.gesture.name || 'Sin título'}
                  </div>
                  <div className="text-[11px] text-blue-200/80 truncate">
                    Editando solo para «{sceneGestureSession.sceneName}» · Las poses clave ±1 del Estudio no se alteran
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCancelSceneGestureEdit}
                    className="px-2.5 py-1.5 text-xs rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCommitSceneGestureEdit('save_library')}
                    className="px-2.5 py-1.5 text-xs font-medium rounded border border-emerald-500/45 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Guardar en Biblioteca y Volver
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCommitSceneGestureEdit('save_scene')}
                    className="px-3 py-1.5 text-xs font-medium rounded bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Guardar en Escena y Volver
                  </button>
                </div>
              </div>
            )}

            {/* Workspace Stage Toolbar (horizontal swipeable single row on mobile) */}
            <div className="px-2.5 lg:px-4 py-1.5 lg:py-2 border-b border-slate-800/90 bg-[#141C2B]/70 flex items-center justify-between gap-2 lg:gap-3 overflow-x-auto no-scrollbar flex-nowrap lg:flex-wrap shrink-0">
              {/* Camera Encuadre */}
              <div className="flex items-center gap-1 p-0.5 bg-[#0F172A] border border-slate-800 rounded-md shrink-0">
                {(Object.keys(cameraViews) as CameraViewId[]).map((vId) => (
                  <button
                    key={vId}
                    type="button"
                    onClick={() => {
                      updateExpr({ view: vId });
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }}
                    className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                      expr.view === vId
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {cameraViews[vId].label}
                  </button>
                ))}
              </div>

              {/* Overlays & Zoom */}
              <div className="flex items-center gap-1.5 shrink-0 lg:flex-wrap">
                <button
                  type="button"
                  onClick={() => setOnionSkinZero((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    onionSkinZero
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                      : 'border-slate-700/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Cebolla 0
                </button>

                <button
                  type="button"
                  onClick={() => setShowGizmo((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    showGizmo
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                      : 'border-slate-700/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  Pivote
                </button>

                <button
                  type="button"
                  onClick={() => setHideHair((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    hideHair
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                      : 'border-slate-700/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {hideHair ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  Sin pelo
                </button>

                <button
                  type="button"
                  disabled={expr.ang === 'back34' || expr.ang === 'back0'}
                  onClick={() => setAutoBlink((v) => !v)}
                  title={
                    expr.ang === 'back34' || expr.ang === 'back0'
                      ? 'Parpadeo no disponible en vistas de espalda'
                      : 'Parpadeo automático natural'
                  }
                  className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none ${
                    autoBlink && expr.ang !== 'back34' && expr.ang !== 'back0'
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                      : 'border-slate-700/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Parpadeo
                </button>

                <div className="flex items-center gap-0.5 pl-1 ml-1 border-l border-slate-800">
                  <button
                    type="button"
                    disabled={historyPast.length === 0}
                    onClick={handleUndo}
                    title="Deshacer (Ctrl+Z)"
                    aria-label="Deshacer"
                    className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={historyFuture.length === 0}
                    onClick={handleRedo}
                    title="Rehacer (Ctrl+Shift+Z)"
                    aria-label="Rehacer"
                    className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1 pl-1 ml-1 border-l border-slate-800">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                    aria-label="Alejar"
                    className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono tabular-nums text-slate-300 w-10 text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(4, Number((z + 0.15).toFixed(2))))}
                    aria-label="Acercar"
                    className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setZoom(1);
                        setPan({ x: 0, y: 0 });
                      }}
                      title="Restablecer cámara"
                      className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

              </div>
            </div>

            {/* Canvas Stage */}
            <div className="relative flex-1 min-h-0 stage-checker overflow-hidden">
              <canvas
                ref={stageCanvasRef}
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                onMouseLeave={handleCanvasMouseUp}
                onTouchStart={handleCanvasTouchStart}
                onTouchMove={handleCanvasTouchMove}
                onTouchEnd={handleCanvasTouchEnd}
                onTouchCancel={handleCanvasTouchEnd}
                onWheel={handleCanvasWheel}
                className={`w-full h-full block cursor-crosshair touch-none ${
                  pickingElbowPivot ? 'ring-2 ring-inset ring-cyan-400/70' : ''
                }`}
              />

              {/* Quiet Unboxed Active Layer Readout */}
              {!sceneGestureSession ? (
                <div className="pointer-events-none absolute top-3 left-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-300 bg-[#0F172A]/80 backdrop-blur-sm px-2.5 py-1 rounded border border-slate-800/80">
                  <span className="font-medium text-slate-100">{activeSlotInfo.label}</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-300">
                    Pivote: {activeSlotInfo.pivot9}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-blue-300">
                    ΔX {activeSlotInfo.dx >= 0 ? `+${activeSlotInfo.dx.toFixed(1)}` : activeSlotInfo.dx.toFixed(1)}px
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-blue-300">
                    W {(activeSlotInfo.scaleX * 100).toFixed(1)}%
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {activeSlotInfo.rotation.toFixed(1)}°
                  </span>
                </div>
              ) : (
                <div className="pointer-events-none absolute top-3 left-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-200 bg-[#0F172A]/85 backdrop-blur-sm px-2.5 py-1 rounded border border-blue-500/40">
                  <span className="font-medium text-blue-200">
                    {sceneGestureSession.gesture.name || 'Actuación'}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="text-slate-300">
                    Previsualizando {HEAD_ANGLE_LABELS[expr.ang]}
                    {expr.flipX ? ' Inv.' : ''}
                  </span>
                </div>
              )}

              <div className="pointer-events-none absolute bottom-2 right-2.5 lg:bottom-2.5 lg:right-3 text-[10px] lg:text-[11px] text-slate-400/90 lg:text-slate-500">
                <span className="lg:hidden">
                  {pickingElbowPivot
                    ? 'Toca el codo · 2 dedos para zoom'
                    : 'Toca capa · 2 dedos zoom/mover'}
                </span>
                <span className="hidden lg:inline">
                  {sceneGestureSession
                    ? 'Rueda para zoom · Shift + Arrastrar para encuadrar · Ajusta expresión y lenguaje corporal a la derecha'
                    : pickingElbowPivot
                      ? 'Haz clic o arrastra sobre la articulación del codo · Shift + Arrastrar para mover vista'
                      : 'Clic para seleccionar · Arrastrar capa para mover ΔX/ΔY · Rueda para zoom · Shift+Arrastrar para encuadrar'}
                </span>
              </div>
            </div>

            {/* Bottom Key-Pose Scrubbing & Turntable Bar (on mobile shown via 'Probar' tab) */}
            <div className="hidden lg:block px-4 py-3 border-t border-slate-800/90 bg-[#141C2B] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-xs text-slate-300">
                  <span className="font-medium">
                    {sceneGestureSession
                      ? 'Lenguaje Corporal de la Actuación (Inclinación y Giro del Gesto)'
                      : 'Probador de Interpolación (−1 ↔ 0 ↔ +1)'}
                  </span>
                  <span className="text-slate-500 hidden sm:inline">·</span>
                  <span className="text-[11px] text-slate-400 hidden sm:inline">
                    {HEAD_ANGLE_LABELS[expr.ang]}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTurntablePlaying(false);
                      updateExpr({
                        yaw: 0,
                        pitch: 0,
                        bodyTurn: 0,
                        bodyPitch: 0,
                        headRoll: 0,
                        bodyRoll: 0,
                      });
                    }}
                    className="px-2.5 py-1 text-[11px] rounded border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Todo a 0
                  </button>
                  {!sceneGestureSession && (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={turntableMode}
                        onChange={(e) => setTurntableMode(e.target.value as TurntableProbeMode)}
                        title="Alcance contextual de la animación continua de giro"
                        className="px-2 py-1 text-[11px] rounded border border-slate-700 bg-[#0F172A] text-slate-200 cursor-pointer"
                      >
                        <option value="active_axis">
                          {inspectorMode === 'groups'
                            ? `Contexto actual (${studioAxis === 'yaw' ? 'Yaw' : 'Pitch'} · ${previewScope === 'both' ? 'Ambos' : previewScope === 'head' ? 'Cabeza' : 'Cuerpo'})`
                            : `Eje de pieza (${editAxis === 'yaw' ? 'Yaw Cabeza' : editAxis === 'pitch' ? 'Pitch Cabeza' : editAxis === 'body' ? 'Giro Cuerpo' : 'Pitch Cuerpo'})`}
                        </option>
                        <option value="full_rig">
                          Todo el rig ({previewScope === 'head' ? 'Solo Cabeza' : previewScope === 'body' ? 'Solo Cuerpo' : 'Yaw + Pitch'})
                        </option>
                        <option value="orbit_3d">Órbita 3D</option>
                        <option value="bow_combo">Inclinación + Giro</option>
                        <option value="roll_nod_combo">Ladeo + Asentir</option>
                        <option value="body_pitch_stress">Estrés doble eje</option>
                        <option value="full_3axis_stress">Estrés 3 ejes</option>
                      </select>
                      <button
                        type="button"
                        onClick={handleToggleTurntable}
                        className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                          turntablePlaying
                            ? 'bg-amber-600 text-white'
                            : 'bg-blue-600 hover:bg-blue-500 text-white'
                        }`}
                      >
                        {turntablePlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            Pausar Giro
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            Probar Giro Continuo
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {/* Yaw Scrubber */}
                <div
                  className={`space-y-1 rounded-md px-2 py-1 -mx-2 -my-1 transition-colors ${
                    turntableActiveAxes.includes('yaw')
                      ? 'bg-blue-500/10 ring-1 ring-blue-500/35'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={
                        turntableActiveAxes.includes('yaw')
                          ? 'text-blue-200 font-medium'
                          : 'text-slate-300'
                      }
                    >
                      Yaw Horizontal
                    </span>
                    <div className="flex items-center gap-1 font-mono tabular-nums text-[11px]">
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('yaw', 'minus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-amber-600/80 text-slate-300 hover:text-white cursor-pointer"
                        >
                          −1
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (sceneGestureSession) {
                            setTurntablePlaying(false);
                            updateExpr({ yaw: 0 });
                          } else {
                            snapToKeyExtreme('yaw', 'zero');
                          }
                        }}
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      >
                        0
                      </button>
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('yaw', 'plus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white cursor-pointer"
                        >
                          +1
                        </button>
                      )}
                      <span className="w-11 text-right text-blue-300">
                        {expr.yaw >= 0 ? `+${expr.yaw.toFixed(2)}` : expr.yaw.toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={expr.yaw}
                    onChange={(e) => {
                      setTurntablePlaying(false);
                      updateExpr({ yaw: parseFloat(e.target.value) });
                    }}
                    className="studio-slider"
                  />
                </div>

                {/* Pitch Scrubber */}
                <div
                  className={`space-y-1 rounded-md px-2 py-1 -mx-2 -my-1 transition-colors ${
                    turntableActiveAxes.includes('pitch')
                      ? 'bg-blue-500/10 ring-1 ring-blue-500/35'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={
                        turntableActiveAxes.includes('pitch')
                          ? 'text-blue-200 font-medium'
                          : 'text-slate-300'
                      }
                    >
                      Pitch Vertical
                    </span>
                    <div className="flex items-center gap-1 font-mono tabular-nums text-[11px]">
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('pitch', 'minus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-amber-600/80 text-slate-300 hover:text-white cursor-pointer"
                        >
                          −1
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (sceneGestureSession) {
                            setTurntablePlaying(false);
                            updateExpr({ pitch: 0 });
                          } else {
                            snapToKeyExtreme('pitch', 'zero');
                          }
                        }}
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      >
                        0
                      </button>
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('pitch', 'plus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white cursor-pointer"
                        >
                          +1
                        </button>
                      )}
                      <span className="w-11 text-right text-blue-300">
                        {expr.pitch >= 0 ? `+${expr.pitch.toFixed(2)}` : expr.pitch.toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={expr.pitch}
                    onChange={(e) => {
                      setTurntablePlaying(false);
                      updateExpr({ pitch: parseFloat(e.target.value) });
                    }}
                    className="studio-slider"
                  />
                </div>

                {/* Body Turn Scrubber */}
                <div
                  className={`space-y-1 rounded-md px-2 py-1 -mx-2 -my-1 transition-colors ${
                    turntableActiveAxes.includes('body')
                      ? 'bg-blue-500/10 ring-1 ring-blue-500/35'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={
                        turntableActiveAxes.includes('body')
                          ? 'text-blue-200 font-medium'
                          : 'text-slate-300'
                      }
                    >
                      Giro Corporal
                    </span>
                    <div className="flex items-center gap-1 font-mono tabular-nums text-[11px]">
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('body', 'minus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-amber-600/80 text-slate-300 hover:text-white cursor-pointer"
                        >
                          −1
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (sceneGestureSession) {
                            setTurntablePlaying(false);
                            updateExpr({ bodyTurn: 0 });
                          } else {
                            snapToKeyExtreme('body', 'zero');
                          }
                        }}
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      >
                        0
                      </button>
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('body', 'plus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white cursor-pointer"
                        >
                          +1
                        </button>
                      )}
                      <span className="w-11 text-right text-blue-300">
                        {expr.bodyTurn >= 0
                          ? `+${expr.bodyTurn.toFixed(2)}`
                          : expr.bodyTurn.toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={expr.bodyTurn}
                    onChange={(e) => {
                      setTurntablePlaying(false);
                      updateExpr({ bodyTurn: parseFloat(e.target.value) });
                    }}
                    className="studio-slider"
                  />
                </div>

                {/* Body Pitch Scrubber */}
                {(() => {
                  const bpRaw = expr.bodyPitch ?? 0;
                  const bpEff = resolveEffectiveBodyPitch(expr);
                  return (
                    <div
                      className={`space-y-1 rounded-md px-2 py-1 -mx-2 -my-1 transition-colors ${
                        turntableActiveAxes.includes('bodyPitch')
                          ? 'bg-emerald-500/10 ring-1 ring-emerald-500/35'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs gap-1">
                        <span
                          className={
                            turntableActiveAxes.includes('bodyPitch')
                              ? 'text-emerald-200 font-medium truncate'
                              : 'text-slate-300 truncate'
                          }
                          title="Inclinación vertical del torso (−1 atrás · +1 adelante)"
                        >
                          Inclinación Cuerpo
                        </span>
                        <div className="flex items-center gap-1 font-mono tabular-nums text-[11px] shrink-0">
                          {!sceneGestureSession && (
                            <button
                              type="button"
                              onClick={() => snapToKeyExtreme('bodyPitch', 'minus1')}
                              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-amber-600/80 text-slate-300 hover:text-white cursor-pointer"
                            >
                              −1
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (sceneGestureSession) {
                                setTurntablePlaying(false);
                                updateExpr({ bodyPitch: 0 });
                              } else {
                                snapToKeyExtreme('bodyPitch', 'zero');
                              }
                            }}
                            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                          >
                            0
                          </button>
                          {!sceneGestureSession && (
                            <button
                              type="button"
                              onClick={() => snapToKeyExtreme('bodyPitch', 'plus1')}
                              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-emerald-600 text-slate-300 hover:text-white cursor-pointer"
                            >
                              +1
                            </button>
                          )}
                          <span
                            className="w-11 text-right text-emerald-300"
                            title={
                              expr.bodyPitchFollowHead
                                ? `Manual ${bpRaw.toFixed(2)} + seguimiento de cabeza = ${bpEff.toFixed(2)}`
                                : undefined
                            }
                          >
                            {bpEff >= 0 ? `+${bpEff.toFixed(2)}` : bpEff.toFixed(2)}
                          </span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.02}
                        value={bpRaw}
                        onChange={(e) => {
                          setTurntablePlaying(false);
                          updateExpr({ bodyPitch: parseFloat(e.target.value) });
                        }}
                        className="studio-slider"
                      />
                      <label className="flex items-center gap-1.5 text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer select-none pt-0.5">
                        <input
                          type="checkbox"
                          checked={Boolean(expr.bodyPitchFollowHead)}
                          onChange={(e) =>
                            updateExpr({ bodyPitchFollowHead: e.target.checked })
                          }
                          className="accent-emerald-500 cursor-pointer w-3 h-3"
                        />
                        <span>Seguir cabeza</span>
                        {expr.bodyPitchFollowHead && Math.abs(expr.pitch) > 0.01 && (
                          <span className="ml-auto font-mono text-[9px] text-emerald-400/90 tabular-nums">
                            {bpRaw.toFixed(2)}→{bpEff.toFixed(2)}
                          </span>
                        )}
                      </label>
                    </div>
                  );
                })()}
              </div>

              {/* Clean secondary strip for rigid Z lateral tilt (headRoll & bodyRoll — zero layer calibration needed) */}
              {(() => {
                const headRollVal = expr.headRoll ?? 0;
                const bodyRollVal = expr.bodyRoll ?? 0;
                const headMaxDeg = expr.ang === 'profile' ? 20 : 22;
                const bodyMaxDeg = expr.ang === 'profile' ? 11 : 14;
                const headDeg = Math.round(headRollVal * headMaxDeg);
                const bodyDeg = Math.round(bodyRollVal * bodyMaxDeg);
                const rollActive =
                  turntablePlaying &&
                  (turntablePlan.includeHeadRoll || turntablePlan.includeBodyRoll);
                return (
                  <div
                    className={`flex flex-wrap items-center gap-4 pt-2 border-t border-slate-800/70 transition-colors ${
                      rollActive ? 'rounded-md bg-violet-500/8 px-2 pb-1 -mx-2' : ''
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0">
                      <span className="font-medium text-violet-200">Ladeo lateral (⟳)</span>
                      <span className="hidden lg:inline text-[10px] text-slate-500">
                        · rotación libre con piernas y pivotes fijos
                      </span>
                    </div>

                    <div className="flex-1 min-w-[160px] flex items-center gap-2">
                      <span className="text-[11px] text-slate-300 shrink-0">Cabeza</span>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.02}
                        value={headRollVal}
                        onChange={(e) => {
                          setTurntablePlaying(false);
                          updateExpr({ headRoll: parseFloat(e.target.value) });
                        }}
                        className="studio-slider flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setTurntablePlaying(false);
                          updateExpr({ headRoll: 0 });
                        }}
                        className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                        title="Centrar ladeo de cabeza"
                      >
                        0
                      </button>
                      <span className="w-9 text-right font-mono tabular-nums text-[11px] text-violet-300">
                        {headDeg > 0 ? `+${headDeg}°` : `${headDeg}°`}
                      </span>
                    </div>

                    <div className="flex-1 min-w-[160px] flex items-center gap-2">
                      <span className="text-[11px] text-slate-300 shrink-0">Torso</span>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.02}
                        value={bodyRollVal}
                        onChange={(e) => {
                          setTurntablePlaying(false);
                          updateExpr({ bodyRoll: parseFloat(e.target.value) });
                        }}
                        className="studio-slider flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setTurntablePlaying(false);
                          updateExpr({ bodyRoll: 0 });
                        }}
                        className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                        title="Centrar ladeo de torso"
                      >
                        0
                      </button>
                      <span className="w-9 text-right font-mono tabular-nums text-[11px] text-violet-300">
                        {bodyDeg > 0 ? `+${bodyDeg}°` : `${bodyDeg}°`}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>
          </main>

          {/* Mobile Probe Sheet (< lg, active when bottom tab === 'probe') */}
          {mobilePanel === 'probe' && (
            <section className="lg:hidden order-2 flex-1 min-h-0 flex flex-col bg-[#141C2B] border-t border-slate-700/80 rounded-t-2xl overflow-hidden">
              <div className="shrink-0 px-3 py-2 border-b border-slate-800/90 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100">Probar Interpolación</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTurntablePlaying(false);
                      updateExpr({
                        yaw: 0,
                        pitch: 0,
                        bodyTurn: 0,
                        bodyPitch: 0,
                        headRoll: 0,
                        bodyRoll: 0,
                      });
                    }}
                    className="px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-700 text-slate-200 bg-[#0F172A] cursor-pointer"
                  >
                    Todo a 0
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileSheetExpanded((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-700/80 bg-[#0F172A] text-slate-200 cursor-pointer"
                  >
                    {mobileSheetExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-4">
                {!sceneGestureSession && (
                  <div className="flex items-center gap-2">
                    <select
                      value={turntableMode}
                      onChange={(e) => setTurntableMode(e.target.value as TurntableProbeMode)}
                      className="flex-1 min-h-[42px] px-2.5 text-xs rounded-lg border border-slate-700 bg-[#0F172A] text-slate-200"
                    >
                      <option value="active_axis">
                        {inspectorMode === 'groups'
                          ? `Contexto actual (${studioAxis === 'yaw' ? 'Yaw' : 'Pitch'} · ${previewScope === 'both' ? 'Ambos' : previewScope === 'head' ? 'Cabeza' : 'Cuerpo'})`
                          : `Eje de pieza (${editAxis === 'yaw' ? 'Yaw Cabeza' : editAxis === 'pitch' ? 'Pitch Cabeza' : editAxis === 'body' ? 'Giro Cuerpo' : 'Pitch Cuerpo'})`}
                      </option>
                      <option value="full_rig">
                        Todo el rig ({previewScope === 'head' ? 'Solo Cabeza' : previewScope === 'body' ? 'Solo Cuerpo' : 'Yaw + Pitch'})
                      </option>
                      <option value="orbit_3d">Órbita 3D</option>
                      <option value="bow_combo">Inclinación + Giro</option>
                      <option value="roll_nod_combo">Ladeo + Asentir</option>
                      <option value="body_pitch_stress">Estrés doble eje</option>
                      <option value="full_3axis_stress">Estrés 3 ejes</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleToggleTurntable}
                      className={`min-h-[42px] px-3.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
                        turntablePlaying ? 'bg-amber-600 text-white' : 'bg-blue-600 text-white'
                      }`}
                    >
                      {turntablePlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      {turntablePlaying ? 'Pausar' : 'Probar'}
                    </button>
                  </div>
                )}

                {!sceneGestureSession && (() => {
                  const displayAxis = turntablePlaying ? liveTurntableState.targetAxis : studioAxis;
                  const displayExtreme = turntablePlaying ? liveTurntableState.extreme : editExtreme;
                  return (
                    <div className="space-y-1.5 p-2 rounded-lg bg-[#0F172A]/80 border border-slate-800/90">
                      <div className="grid grid-cols-2 gap-1">
                        {(['yaw', 'pitch'] as const).map((axId) => (
                          <button
                            key={axId}
                            type="button"
                            onClick={() => handleStudioAxisChange(axId)}
                            className={`min-h-[38px] px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                              displayAxis === axId
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                            }`}
                          >
                            {axId === 'yaw' ? 'Yaw (Horiz.)' : 'Pitch (Vert.)'}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['minus1', 'Pose −1', 'bg-amber-600/90 text-white'],
                            ['zero', 'Pose 0', 'bg-emerald-600/90 text-white'],
                            ['plus1', 'Pose +1', 'bg-blue-600 text-white'],
                          ] as const
                        ).map(([extId, lbl, activeCls]) => (
                          <button
                            key={extId}
                            type="button"
                            onClick={() => handleStudioExtremeChange(extId)}
                            className={`min-h-[38px] px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                              displayExtreme === extId
                                ? activeCls
                                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {(
                  [
                    { label: 'Yaw Horizontal', axis: 'yaw' as const, val: expr.yaw, set: (v: number) => updateExpr({ yaw: v }) },
                    { label: 'Pitch Vertical', axis: 'pitch' as const, val: expr.pitch, set: (v: number) => updateExpr({ pitch: v }) },
                    { label: 'Giro Corporal', axis: 'body' as const, val: expr.bodyTurn, set: (v: number) => updateExpr({ bodyTurn: v }) },
                    { label: 'Inclinación Corporal', axis: 'bodyPitch' as const, val: expr.bodyPitch ?? 0, set: (v: number) => updateExpr({ bodyPitch: v }) },
                  ]
                ).map((item) => {
                  const isActiveAxis = turntableActiveAxes.includes(item.axis);
                  return (
                  <div
                    key={item.axis}
                    className={`space-y-1.5 rounded-lg p-2 -mx-2 transition-colors ${
                      isActiveAxis
                        ? item.axis === 'bodyPitch'
                          ? 'bg-emerald-500/10 ring-1 ring-emerald-500/35'
                          : 'bg-blue-500/10 ring-1 ring-blue-500/35'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={`font-medium ${
                          isActiveAxis
                            ? item.axis === 'bodyPitch'
                              ? 'text-emerald-200'
                              : 'text-blue-200'
                            : 'text-slate-200'
                        }`}
                      >
                        {item.label}
                      </span>
                      <div className="flex items-center gap-1.5 font-mono tabular-nums">
                        {!sceneGestureSession && (
                          <>
                            <button
                              type="button"
                              onClick={() => snapToKeyExtreme(item.axis, 'minus1')}
                              className="min-h-[32px] min-w-[34px] rounded bg-slate-800 text-slate-200 cursor-pointer"
                            >
                              −1
                            </button>
                            <button
                              type="button"
                              onClick={() => snapToKeyExtreme(item.axis, 'zero')}
                              className="min-h-[32px] min-w-[34px] rounded bg-slate-800 text-slate-200 cursor-pointer"
                            >
                              0
                            </button>
                            <button
                              type="button"
                              onClick={() => snapToKeyExtreme(item.axis, 'plus1')}
                              className="min-h-[32px] min-w-[34px] rounded bg-slate-800 text-slate-200 cursor-pointer"
                            >
                              +1
                            </button>
                          </>
                        )}
                        <span className="w-11 text-right text-blue-300">
                          {item.val >= 0 ? `+${item.val.toFixed(2)}` : item.val.toFixed(2)}
                        </span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.02}
                      value={item.val}
                      onChange={(e) => {
                        setTurntablePlaying(false);
                        item.set(parseFloat(e.target.value));
                      }}
                      className="studio-slider"
                    />
                  </div>
                  );
                })}

                <div className="pt-3 border-t border-slate-800/80 space-y-3">
                  <div className="text-[11px] font-medium text-violet-200">Ladeo lateral (⟳)</div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300">Cabeza</span>
                      <span className="font-mono tabular-nums text-violet-300">
                        {Math.round((expr.headRoll ?? 0) * (expr.ang === 'profile' ? 20 : 22))}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.02}
                      value={expr.headRoll ?? 0}
                      onChange={(e) => {
                        setTurntablePlaying(false);
                        updateExpr({ headRoll: parseFloat(e.target.value) });
                      }}
                      className="studio-slider"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300">Torso</span>
                      <span className="font-mono tabular-nums text-violet-300">
                        {Math.round((expr.bodyRoll ?? 0) * (expr.ang === 'profile' ? 11 : 14))}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.02}
                      value={expr.bodyRoll ?? 0}
                      onChange={(e) => {
                        setTurntablePlaying(false);
                        updateExpr({ bodyRoll: parseFloat(e.target.value) });
                      }}
                      className="studio-slider"
                    />
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Right Inspector */}
          <aside
            className={`${
              mobilePanel === 'inspector'
                ? 'flex flex-1 min-h-0 w-full order-3 rounded-t-2xl border-t border-slate-700/80'
                : 'hidden'
            } lg:flex lg:order-3 lg:w-[356px] lg:rounded-none lg:border-t-0 lg:border-l lg:border-slate-800/90 shrink-0 bg-[#141C2B] flex-col min-h-0`}
          >
            <div className="lg:hidden shrink-0 px-3 py-2 border-b border-slate-800/90 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-100 truncate">
                {inspectorMode === 'groups'
                  ? `Ajustes · Grupos (${studioAxis === 'yaw' ? 'Yaw' : 'Pitch'})`
                  : `Ajustes · ${activeSlotInfo.label.split(' (')[0]}`}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileSheetExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-700/80 bg-[#0F172A] text-slate-200 cursor-pointer"
                >
                  {mobileSheetExpanded ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      Ver personaje
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      Expandir
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetExpanded(false);
                    setMobilePanel('canvas');
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-700/80 bg-[#0F172A] text-slate-200 cursor-pointer"
                >
                  Lienzo
                </button>
              </div>
            </div>
            {(() => {
              const visibleInspectorTabs: Array<[InspectorTab, string]> = sceneGestureSession
                ? [
                    ['expressions', 'Expresiones'],
                    ['bodyPhysics', 'Posturas y Física'],
                  ]
                : [
                    ['poses', 'Poses Clave'],
                    ...(isFaceContext ? ([['expressions', 'Expresiones']] as Array<[InspectorTab, string]>) : []),
                    ...(isBodyGroupContext
                      ? ([['bodyPhysics', 'Posturas y Física']] as Array<[InspectorTab, string]>)
                      : []),
                    ['ai', 'IA Estudio'],
                  ];
              const gridColsClass =
                visibleInspectorTabs.length >= 4
                  ? 'grid-cols-4'
                  : visibleInspectorTabs.length === 3
                    ? 'grid-cols-3'
                    : 'grid-cols-2';
              return (
                <div className="p-2.5 border-b border-slate-800/80">
                  <div className={`grid gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-md ${gridColsClass}`}>
                    {visibleInspectorTabs.map(([id, lbl]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setInspectorTab(id)}
                        className={`py-1.5 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                          inspectorTab === id
                            ? id === 'ai'
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {id === 'ai' ? (
                          <span className="inline-flex items-center gap-1">
                            <Sparkles className="w-3 h-3 shrink-0" />
                            <span>IA</span>
                          </span>
                        ) : (
                          lbl
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}

            <div className="flex-1 overflow-y-auto studio-scroll p-4">
              {inspectorTab === 'ai' && !sceneGestureSession ? (
                <StudioAiAssistant
                  bundle={bundle}
                  expr={expr}
                  onPreviewExpression={(patch) => setExpr((prev) => ({ ...prev, ...patch }))}
                  onSaveToLibrary={handleUpsertLibraryItem}
                />
              ) : inspectorTab === 'poses' && !sceneGestureSession ? (
                <PoseInspector
                  ang={expr.ang}
                  axis={editAxis}
                  extreme={editExtreme}
                  selectedSlot={selectedSlot}
                  selectedSlots={selectedSlots}
                  activeFrontBackPair={activeFrontBackPair}
                  profile={profile}
                  capabilities={bundle.capabilities}
                  rigDefinition={bundle.rigDefinition}
                  bundle={bundle}
                  expr={expr}
                  activeNodeKey={selectedOutlinerMapping?.activeNodeKey || ''}
                  layerMapping={selectedOutlinerMapping}
                  autoRigNotice={autoRigNotice}
                  onAxisChange={handleAxisChange}
                  onExtremeChange={(ext) => snapToKeyExtreme(editAxis, ext)}
                  onSelectSlot={handleSelectSlot}
                  onClearMultiSelect={handleClearMultiSelect}
                  onApplyRelativeMultiDelta={handleApplyRelativeMultiDelta}
                  syncBothArms={syncBothArms}
                  syncArmsMirror={syncArmsMirror}
                  isolateAxisPreview={isolateAxisPreview}
                  lockZeroDrag={lockZeroDrag}
                  onToggleIsolateAxisPreview={() => setIsolateAxisPreview((v) => !v)}
                  onToggleLockZeroDrag={() => setLockZeroDrag((v) => !v)}
                  onToggleSyncBothArms={() => setSyncBothArms((v) => !v)}
                  onToggleSyncArmsMirror={() => setSyncArmsMirror((v) => !v)}
                  onToggleEditedManually={handleToggleEditedManually}
                  onUpdateTransform={handleUpdateTransform}
                  onUpdateParentRule={handleUpdateParentRule}
                  onUpdateHierarchyMode={handleUpdateHierarchyMode}
                  onUpdateClipToHeadBase={handleUpdateClipToHeadBase}
                  onUpdateArmConfig={handleUpdateArmConfig}
                  onUpdateBridgePoses={handleUpdateBridgePoses}
                  onUpdateTurnCalibrationProfile={handleUpdateTurnCalibrationProfile}
                  onChangeExpr={updateExpr}
                  onUpdateArmIntent={handleUpdateArmIntent}
                  armEditTarget={armEditTarget}
                  onArmEditTargetChange={setArmEditTarget}
                  pickingElbowPivot={pickingElbowPivot}
                  onTogglePickingElbowPivot={() => setPickingElbowPivot((p) => !p)}
                  onMirrorToOpposite={handleMirrorToOpposite}
                  onSuggestFullPose={handleSuggestFullPose}
                  onResetSlot={handleResetSlot}
                  onResetSlots={handleResetSlots}
                  onUpdateBodyPitchCervical={handleUpdateBodyPitchCervical}
                  onResetProfileToDefault={() => {
                    commitProfileChange(() =>
                      createNeutralPoseProfile(bundle.rigDefinition.name)
                    );
                    setAutoRigNotice(null);
                  }}
                  onReplaceLayerPng={handleReplaceSelectedLayerPng}
                  onOpenLayerPicker={() => setLayerPickerOpen(true)}
                  onRestoreLayerOrigin={handleRestoreSelectedLayerOrigin}
                  onOpenAddArmCombo={(ctx) => setAddArmComboContext(ctx)}
                  onSelectGroupSlots={handleSelectGroupSlots}
                  onJumpToPhysicsTab={() => setInspectorTab('bodyPhysics')}
                  inspectorMode={inspectorMode}
                  onInspectorModeChange={(nextMode) => {
                    setInspectorMode(nextMode);
                    if (nextMode === 'groups') setSyncBothArms(false);
                  }}
                  previewScope={previewScope}
                  onPreviewScopeChange={handlePreviewScopeChange}
                  onStudioAxisChange={handleStudioAxisChange}
                  onStudioExtremeChange={handleStudioExtremeChange}
                  onSuggestUnifiedPose={handleSuggestUnifiedPose}
                  onApplyStudioGroupDelta={handleApplyStudioGroupDelta}
                  onMirrorStudioGroup={handleMirrorStudioGroup}
                  onResetStudioGroup={handleResetStudioGroup}
                  onUpdateBodyYawNeck={handleUpdateBodyYawNeck}
                  liveExtreme={turntablePlaying ? liveTurntableState.extreme : undefined}
                  liveAxis={turntablePlaying ? liveTurntableState.targetAxis : undefined}
                  onUpdateBodyPitchForearmOverlap={handleUpdateBodyPitchForearmOverlap}
                />
              ) : (
                <ExpressionControls
                  bundle={bundle}
                  expr={expr}
                  mode={
                    inspectorTab === 'poses' || inspectorTab === 'ai'
                      ? 'expressions'
                      : inspectorTab
                  }
                  expressionLibrary={expressionLibrary}
                  onChange={updateExpr}
                  onApplyPreset={(patch) => setExpr((prev) => ({ ...prev, ...patch }))}
                  onSaveToLibrary={handleUpsertLibraryItem}
                  onSaveBodyPose={handleSaveBodyPose}
                  onUpdateArmIntent={handleUpdateArmIntent}
                  variantAiNotes={bundle.rigDefinition.variantAiNotes}
                  onUpdateVariantAiNote={handleUpdateVariantAiNote}
                  onOpenShowcase={() => navigateSection('matrix')}
                  onRandomize={handleRandomizeExpr}
                  onResetExpression={() =>
                    setExpr((prev) => {
                      const targetAng = sceneGestureSession ? prev.ang : DEFAULT_EXPRESSION.ang;
                      const nextBase: ExpressionState = {
                        ...DEFAULT_EXPRESSION,
                        armR: resolveArmPoseId(bundle.capabilities, 'Right', DEFAULT_EXPRESSION.armR, targetAng),
                        armL: resolveArmPoseId(bundle.capabilities, 'Left', DEFAULT_EXPRESSION.armL, targetAng),
                        ...(sceneGestureSession
                          ? {
                              ang: prev.ang,
                              view: prev.view,
                              flipX: prev.flipX,
                              preserveMoleSide: prev.preserveMoleSide,
                            }
                          : {}),
                      };
                      return clampExpressionForBundle(nextBase, bundle);
                    })
                  }
                  hideLibrarySaver={Boolean(sceneGestureSession)}
                />
              )}
            </div>
          </aside>

          {/* Fixed Bottom Thumb-Zone Tab Bar (Mobile < lg) */}
          <nav
            aria-label="Navegación del Estudio"
            className="lg:hidden order-4 shrink-0 bg-[#141C2B]/95 backdrop-blur-md border-t border-slate-800/90 pb-safe z-30"
          >
            <div className="grid grid-cols-4 h-14">
              {(
                [
                  { id: 'canvas' as const, label: 'Lienzo', Icon: Maximize2 },
                  { id: 'layers' as const, label: 'Capas', Icon: Layers },
                  { id: 'inspector' as const, label: 'Ajustes', Icon: SlidersHorizontal },
                  { id: 'probe' as const, label: 'Probar', Icon: Play },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = mobilePanel === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      if (id === 'canvas' || mobilePanel === id) {
                        setMobileSheetExpanded(false);
                      }
                      setMobilePanel(id);
                    }}
                    className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                      active ? 'text-blue-400' : 'text-slate-400 active:text-slate-200'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 left-3 right-3 h-0.5 rounded-full bg-blue-500"
                      />
                    )}
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      )}

      {bundle && selectedOutlinerMapping && (
        <LayerPickerModal
          isOpen={layerPickerOpen}
          title={`Elegir capa para ${activeSlotInfo.label.split(' (')[0]}`}
          targetDescription={`Reemplazará: ${selectedOutlinerMapping.targetLabel}`}
          bundle={bundle}
          currentPath={
            selectedOutlinerMapping.override?.sourceRawPath ||
            selectedOutlinerMapping.node?.sourcePath ||
            ''
          }
          mode="layer"
          filterHint={{
            ...inferOutlinerSlotFilterHint(selectedSlot, armEditTarget),
            view: expr.ang,
          }}
          allowUploadPng
          allowClear={Boolean(selectedOutlinerMapping.override)}
          onSelect={(rp) => handleShareSelectedLayerFromRaw(rp)}
          onUploadPng={(file) => handleReplaceSelectedLayerPng(file)}
          onClear={() => handleRestoreSelectedLayerOrigin()}
          onClose={() => setLayerPickerOpen(false)}
        />
      )}

      {bundle && (
        <AddArmCombinationModal
          context={addArmComboContext}
          bundle={bundle}
          onCreatePsdCombination={handleCreatePsdArmCombination}
          onCreatePngCombination={handleCreatePngArmCombination}
          onClose={() => setAddArmComboContext(null)}
        />
      )}

      <ProjectImportModal
        isOpen={Boolean(pendingProjectImport)}
        fileName={pendingProjectImport?.fileName || ''}
        parsed={pendingProjectImport?.parsed || null}
        parseError={pendingProjectImport?.parseError || null}
        hasExistingData={hasExistingProjectData}
        currentCharacterName={
          characterList.find((c) => c.id === activeCharacterId)?.name ||
          bundle?.rigDefinition.name ||
          null
        }
        busy={projectImportBusy}
        onConfirm={handleConfirmProjectImport}
        onClose={() => {
          if (!projectImportBusy) setPendingProjectImport(null);
        }}
      />
    </div>
  );
}
