import {
  Check,
  ChevronDown,
  ChevronRight,
  Columns2,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FileUp,
  FlipHorizontal2,
  ImagePlus,
  Keyboard,
  Layers,
  Link2,
  Lock,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  User,
  Users,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOnlineStatus } from './hooks/usePWA';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ExpressionControls } from './components/ExpressionControls';
import { InfoTip } from './components/InfoTip';
import {
  AddArmCombinationModal,
  type AddArmCombinationContext,
} from './components/AddArmCombinationModal';
import { LayerLegendStrip } from './components/LayerLegendStrip';
import { LayerPickerModal } from './components/LayerPickerModal';
import { M3SegmentedBar, M3SliderTrack, M3Switch } from './components/M3Controls';
import { PoseInspector } from './components/PoseInspector';
import { CharacterImportModal } from './components/CharacterImportModal';
import { ProjectImportModal } from './components/ProjectImportModal';
import { SceneActingOverlayModal } from './components/SceneActingOverlayModal';
import { StudioAiAssistant } from './components/StudioAiAssistant';
import { StudioMobileProbeDock } from './components/StudioMobileProbeDock';
import { StudioShortcutsModal } from './components/StudioModeToggleAndShortcuts';
import { ReferenceCompareProvider } from './components/ReferenceCompareContext';
import {
  getGuideLineColor,
  StudioGuideOverlay,
  type StudioGuideLine,
} from './components/StudioGuideOverlay';
import { computeWorldProportionGuides } from './rig/modelSheet';
import { StudioReferenceViewport } from './components/StudioReferenceViewport';
import { ZStackOutliner } from './components/ZStackOutliner';
import type {
  ExternalSceneLoadSignal,
  SceneGestureCommitSignal,
  SceneGestureEditRequest,
} from './components/SceneDirectorView';

import type { SheetSubTab, WorkshopSubTab } from './components/PerformanceSheetView';

const PerformanceSheetView = lazy(() =>
  import('./components/PerformanceSheetView').then((m) => ({
    default: m.PerformanceSheetView,
  }))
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
  getDefaultAngleFromCapabilities,
  resolveArmPoseForView,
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
  loadStoredCharacterRecord,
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
  applyParsedCharacterArchive,
  applyParsedProjectArchive,
  detectArchiveFormat,
  exportCharacterToZipBlob,
  exportProjectToZipBlob,
  exportStoredCharacterToZipBlob,
  parseCharacterArchiveInput,
  parseProjectArchiveInput,
  type ArchiveCharacterInput,
  type CharacterImportConflictMode,
  type LiveSceneMediaSnapshot,
  type ParsedCharacterArchive,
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
  DEFAULT_GESTURES,
  gestureToExpressionPatch,
  loadGestureLibrary,
  loadStoredSceneProject,
  saveGestureLibrary,
  saveStoredSceneProject,
  SCENE_STORAGE_KEY,
  type GestureAction,
} from './rig/sceneDirector';
import {
  loadActiveSceneMedia,
  replaceAllActiveSceneMedia,
} from './rig/sceneMediaStorage';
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
  resolveStudioRestingArmsForView,
  updateBodyPitchCervicalAdjustInProfile,
  updateBodyPitchForearmOverlapInProfile,
  type GroupAxisDeltaInput,
  type StudioGroupDescriptor,
  type TurntableProbeMode,
} from './rig/studioGroups';
import {
  isSlotHiddenInPreview,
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
  CharacterLibraryEntry,
  CustomArmCombination,
  CustomSlotParent,
  ExpressionState,
  FacialRigRules,
  HeadAngle,
  HeadSlotId,
  HierarchyCompensationMode,
  KeyExtreme,
  LayerKeyTransform,
  PoseAxis,
  RigAssetBundle,
  RigDefinition,
  RigPoseProfile,
  RigSlotId,
  ShadowRigRules,
  SlotParentRule,
  StudioAxis,
  StudioInspectorMode,
  StudioPreviewScope,
  TurnCalibrationProfile,
  VariantNoteCategory,
} from './types/rig';

type TopSection = 'studio' | 'workshop' | 'scene' | 'psd' | 'export';
type WorkshopMode = 'acting' | 'library' | 'sheet';
type InspectorTab = 'expressions' | 'bodyPhysics' | 'ai';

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
  const nextAng: HeadAngle = availableAngles.includes(prev.ang)
    ? prev.ang
    : getDefaultAngleFromCapabilities(caps);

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

  const nextArmR = resolveArmPoseForView(caps, 'Right', prev.armR, nextAng);
  const nextArmL = resolveArmPoseForView(caps, 'Left', prev.armL, nextAng);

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
    armR: nextArmR,
    armL: nextArmL,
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
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }
    return 'dark';
  });
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', themeMode === 'dark');
    }
    try {
      localStorage.setItem('rigstudio_theme_mode', themeMode);
    } catch {
      // ignore storage quota errors
    }
  }, [themeMode]);
  const toggleThemeMode = useCallback(() => {
    setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const [section, setSection] = useState<TopSection>('psd');
  const [workshopMode, setWorkshopMode] = useState<WorkshopMode>('acting');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('expressions');

  const [bundle, setBundle] = useState<RigAssetBundle | null>(null);
  const [bootingSaved, setBootingSaved] = useState(true);
  const [characterList, setCharacterList] = useState<CharacterLibraryEntry[]>(loadCharacterIndex);
  const [activeCharacterId, setActiveCharIdState] = useState<string>(getActiveCharacterId);
  const [charDropdownOpen, setCharDropdownOpen] = useState(false);
  const charMenuRef = useRef<HTMLDivElement | null>(null);
  const projectImportInputRef = useRef<HTMLInputElement | null>(null);
  const characterImportInputRef = useRef<HTMLInputElement | null>(null);
  const sceneSnapshotGetterRef = useRef<(() => LiveSceneMediaSnapshot) | null>(null);

  const [projectExportBusy, setProjectExportBusy] = useState(false);
  const [projectImportBusy, setProjectImportBusy] = useState(false);
  const [characterExportBusyId, setCharacterExportBusyId] = useState<string | null>(null);
  const [characterImportBusy, setCharacterImportBusy] = useState(false);
  const [projectNotice, setProjectNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [pendingProjectImport, setPendingProjectImport] = useState<{
    fileName: string;
    parsed: ParsedProjectArchive | null;
    parseError: string | null;
  } | null>(null);
  const [pendingCharacterImport, setPendingCharacterImport] = useState<{
    fileName: string;
    parsed: ParsedCharacterArchive | null;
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
  type HistoryViewContext = {
    ang: HeadAngle;
    editAxis: PoseAxis;
    editExtreme: KeyExtreme;
    previewScope: StudioPreviewScope;
    inspectorMode: StudioInspectorMode;
  };
  type HistorySnapshot = {
    characterId: string | null;
    profile: RigPoseProfile;
    rigDefinition: RigDefinition | null;
    viewContext?: HistoryViewContext;
  };
  const [historyPast, setHistoryPast] = useState<HistorySnapshot[]>([]);
  const [historyFuture, setHistoryFuture] = useState<HistorySnapshot[]>([]);
  const historyPastRef = useRef<HistorySnapshot[]>([]);
  const historyFutureRef = useRef<HistorySnapshot[]>([]);
  historyPastRef.current = historyPast;
  historyFutureRef.current = historyFuture;
  const lastCoalesceRef = useRef<{ key: string; ts: number }>({ key: '', ts: 0 });
  const [expr, setExpr] = useState<ExpressionState>(DEFAULT_EXPRESSION);

  // Keyframe editing state
  const [editAxis, setEditAxis] = useState<PoseAxis>('yaw');
  const [editExtreme, setEditExtreme] = useState<KeyExtreme>('plus1');
  const [previewScope, setPreviewScope] = useState<StudioPreviewScope>('both');
  const [inspectorMode, setInspectorMode] = useState<StudioInspectorMode>('groups');
  const studioAxis = mapStudioAxisFromPoseAxis(editAxis);
  const latestViewContextRef = useRef<HistoryViewContext>({
    ang: expr.ang,
    editAxis,
    editExtreme,
    previewScope,
    inspectorMode,
  });
  latestViewContextRef.current = {
    ang: expr.ang,
    editAxis,
    editExtreme,
    previewScope,
    inspectorMode,
  };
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
  const [desktopOutlinerOpen, setDesktopOutlinerOpen] = useState(false);
  const [hiddenSlots, setHiddenSlots] = useState<Set<string>>(() => new Set());
  const [armEditTarget, setArmEditTarget] = useState<'upper' | 'forearm'>('upper');
  const [pickingElbowPivot, setPickingElbowPivot] = useState(false);
  const prePickArmEditTargetRef = useRef<'upper' | 'forearm' | null>(null);
  const [workshopSubTab, setWorkshopSubTab] = useState<WorkshopSubTab>('gestures');
  const [sheetSubTab, setSheetSubTab] = useState<SheetSubTab>('turnaround');
  const [layerPickerOpen, setLayerPickerOpen] = useState(false);
  const [addArmComboContext, setAddArmComboContext] =
    useState<AddArmCombinationContext | null>(null);

  // Stage visual aids & synchronized view comparator
  const [onionSkinZero, setOnionSkinZero] = useState(true);
  const [showGizmo, setShowGizmo] = useState(true);
  const [hideHair, setHideHair] = useState(false);
  const [autoBlink, setAutoBlink] = useState(false);
  const [blinkClosed, setBlinkClosed] = useState(false);
  const [stageAidsOpen, setStageAidsOpen] = useState(false);
  const stageAidsRef = useRef<HTMLDivElement | null>(null);
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [referenceAng, setReferenceAng] = useState<HeadAngle>('fr');
  const [pipExpanded, setPipExpanded] = useState(false);
  const [showRefGuides, setShowRefGuides] = useState<boolean>(() => {
    try {
      return localStorage.getItem('studio_ref_guides_on') === '1';
    } catch {
      return false;
    }
  });
  const [guidesEditable, setGuidesEditable] = useState(false);
  const [guideWorldOverrides, setGuideWorldOverrides] = useState<
    Record<string, Record<string, number>>
  >(() => {
    try {
      const raw = localStorage.getItem('studio_ref_guide_world_v2');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });
  const [probeAdvancedOpen, setProbeAdvancedOpen] = useState(false);
  const [mobileProbeExpanded, setMobileProbeExpanded] = useState(false);
  const [turntablePlaying, setTurntablePlaying] = useState(false);
  const [turntableMode, setTurntableMode] = useState<TurntableProbeMode>('active_axis');
  const [syncBothArms, setSyncBothArms] = useState(false);
  const [syncArmsMirror, setSyncArmsMirror] = useState(true);
  const [isolateAxisPreview, setIsolateAxisPreview] = useState(true);
  const [lockZeroDrag, setLockZeroDrag] = useState(true);
  const [studioLockRestingArms, setStudioLockRestingArms] = useState(true);
  const savedCustomArmsRef = useRef<{
    armR: string;
    armL: string;
    forearmRotR: number;
    forearmRotL: number;
  } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  // Mobile / portrait touch workspace state (< lg)
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'canvas' | 'layers' | 'inspector'>('canvas');
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);
  const [showStudioShortcuts, setShowStudioShortcuts] = useState(false);
  const isOnline = useOnlineStatus();

  const touchGestureRef = useRef<{
    mode: 'none' | 'drag_layer' | 'pinch_pan';
    startDist: number;
    startZoom: number;
    startMidX: number;
    startMidY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  // In-context Scene-Gesture Editing Overlay directly over Escenas (isolated from Studio & ±1 rig keyposes)
  const [sceneGestureSession, setSceneGestureSession] =
    useState<SceneGestureEditRequest | null>(null);
  const [sceneCommitSignal, setSceneCommitSignal] =
    useState<SceneGestureCommitSignal | null>(null);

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
    if (pickingElbowPivot && section !== 'studio') {
      setPickingElbowPivot(false);
      elbowDragRef.current = false;
      if (prePickArmEditTargetRef.current) {
        setArmEditTarget(prePickArmEditTargetRef.current);
        prePickArmEditTargetRef.current = null;
      }
    }
  }, [pickingElbowPivot, section]);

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

  // Auto-open left Outliner when switching into Piece mode or Orden Z in Estudio
  useEffect(() => {
    if (section === 'studio' && (inspectorMode === 'piece' || outlinerMode === 'zstack')) {
      setDesktopOutlinerOpen(true);
    }
  }, [section, inspectorMode, outlinerMode]);

  // Close stage aids popover on outside click
  useEffect(() => {
    if (!stageAidsOpen) return;
    const onDown = (evt: MouseEvent) => {
      if (stageAidsRef.current && !stageAidsRef.current.contains(evt.target as Node)) {
        setStageAidsOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [stageAidsOpen]);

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
            setExpr((prev) =>
              applyNeutralPoseForView(
                prev,
                restoredBundle,
                getDefaultAngleFromCapabilities(restoredBundle.capabilities)
              )
            );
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

  const latestProfileRef = useRef(profile);
  latestProfileRef.current = profile;
  const latestBundleRef = useRef(bundle);
  latestBundleRef.current = bundle;
  const pendingBundleSaveRef = useRef<{
    id: string;
    bundle: RigAssetBundle;
    assetsUnchanged: boolean;
  } | null>(null);
  const bundleSaveTimerRef = useRef<number | null>(null);
  const bundleSaveSeqRef = useRef(0);

  const pendingProfileSaveRef = useRef<{ id: string; profile: RigPoseProfile } | null>(null);
  const profileSaveTimerRef = useRef<number | null>(null);
  const lastPersistedProfileRef = useRef<{ id: string; profile: RigPoseProfile } | null>(null);

  const resetHistoryState = useCallback(() => {
    historyPastRef.current = [];
    historyFutureRef.current = [];
    lastCoalesceRef.current = { key: '', ts: 0 };
    setHistoryPast([]);
    setHistoryFuture([]);
  }, []);

  const cancelPendingProfileSave = useCallback((onlyForId?: string) => {
    if (onlyForId && pendingProfileSaveRef.current?.id !== onlyForId) return;
    if (profileSaveTimerRef.current !== null) {
      window.clearTimeout(profileSaveTimerRef.current);
      profileSaveTimerRef.current = null;
    }
    pendingProfileSaveRef.current = null;
  }, []);

  const cancelPendingBundleSave = useCallback(
    (onlyForId?: string) => {
      if (onlyForId && pendingBundleSaveRef.current?.id !== onlyForId) return;
      if (bundleSaveTimerRef.current !== null) {
        window.clearTimeout(bundleSaveTimerRef.current);
        bundleSaveTimerRef.current = null;
      }
      pendingBundleSaveRef.current = null;
      cancelPendingProfileSave(onlyForId);
    },
    [cancelPendingProfileSave]
  );

  const flushPendingBundleSave = useCallback(async () => {
    if (bundleSaveTimerRef.current !== null) {
      window.clearTimeout(bundleSaveTimerRef.current);
      bundleSaveTimerRef.current = null;
    }
    const pending = pendingBundleSaveRef.current;
    if (!pending) return;
    pendingBundleSaveRef.current = null;
    // Bundle save already persists latestProfileRef.current, so cancel any stale profile-only write for this id.
    cancelPendingProfileSave(pending.id);
    const seq = bundleSaveSeqRef.current;
    const profileToPersist = latestProfileRef.current;
    try {
      await saveCustomCharacter(
        pending.id,
        pending.bundle.rigDefinition.name,
        pending.bundle,
        profileToPersist,
        { reuseBlobsIfUnchanged: pending.assetsUnchanged }
      );
      lastPersistedProfileRef.current = { id: pending.id, profile: profileToPersist };
      if (seq === bundleSaveSeqRef.current) {
        setCharacterList(loadCharacterIndex());
      }
    } catch (err) {
      console.warn('[characterStorage] No se pudo guardar los cambios del rig:', err);
    }
  }, [cancelPendingProfileSave]);

  const flushPendingProfileSave = useCallback(async () => {
    if (profileSaveTimerRef.current !== null) {
      window.clearTimeout(profileSaveTimerRef.current);
      profileSaveTimerRef.current = null;
    }
    const pending = pendingProfileSaveRef.current;
    if (!pending) return;
    pendingProfileSaveRef.current = null;
    await updateCustomCharacterProfileOnly(pending.id, pending.profile);
    lastPersistedProfileRef.current = { id: pending.id, profile: pending.profile };
  }, []);

  const flushAllPendingRigSaves = useCallback(async () => {
    if (pendingBundleSaveRef.current) {
      await flushPendingBundleSave();
    } else if (pendingProfileSaveRef.current) {
      await flushPendingProfileSave();
    }
  }, [flushPendingBundleSave, flushPendingProfileSave]);

  useEffect(() => {
    const onPageHide = () => {
      if (pendingBundleSaveRef.current) {
        void flushPendingBundleSave();
      } else if (pendingProfileSaveRef.current) {
        void flushPendingProfileSave();
      }
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      if (bundleSaveTimerRef.current !== null) {
        window.clearTimeout(bundleSaveTimerRef.current);
        bundleSaveTimerRef.current = null;
      }
      if (profileSaveTimerRef.current !== null) {
        window.clearTimeout(profileSaveTimerRef.current);
        profileSaveTimerRef.current = null;
      }
    };
  }, [flushPendingBundleSave, flushPendingProfileSave]);

  // Persist profile edits to IndexedDB for saved custom characters
  useEffect(() => {
    if (bundle && activeCharacterId && bundle.rigDefinition.id === activeCharacterId) {
      const last = lastPersistedProfileRef.current;
      if (last && last.id === activeCharacterId && last.profile === profile) {
        return;
      }
      pendingProfileSaveRef.current = { id: activeCharacterId, profile };
      if (profileSaveTimerRef.current !== null) {
        window.clearTimeout(profileSaveTimerRef.current);
      }
      profileSaveTimerRef.current = window.setTimeout(() => {
        void flushPendingProfileSave();
      }, 350);
    }
  }, [profile, activeCharacterId, bundle, flushPendingProfileSave]);

  const handleSelectCharacter = useCallback(
    async (targetId: string) => {
      setCharDropdownOpen(false);
      setTurntablePlaying(false);
      setPickingElbowPivot(false);
      elbowDragRef.current = false;
      setSceneGestureSession(null);
      if (prePickArmEditTargetRef.current) {
        setArmEditTarget(prePickArmEditTargetRef.current);
        prePickArmEditTargetRef.current = null;
      }
      await flushAllPendingRigSaves();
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
        cancelPendingBundleSave(data.id);
        lastPersistedProfileRef.current = { id: data.id, profile: data.profile };
        latestBundleRef.current = rebuilt;
        latestProfileRef.current = data.profile;
        setActiveCharacterId(data.id);
        setActiveCharIdState(data.id);
        setBundle(rebuilt);
        setProfile(data.profile);
        savedCustomArmsRef.current = null;
        resetHistoryState();
        setLastPsdImport(null);
        setExpr((prev) =>
          applyNeutralPoseForView(
            prev,
            rebuilt,
            getDefaultAngleFromCapabilities(rebuilt.capabilities)
          )
        );
        setSelectedSlot((prev) => clampSelectedSlotForBundle(prev, rebuilt));
        setSection((cur) => (cur === 'psd' ? 'studio' : cur));
      } catch {
        // ignore
      }
    },
    [flushAllPendingRigSaves, cancelPendingBundleSave, resetHistoryState]
  );

  const handleDeleteCharacter = useCallback(
    async (id: string) => {
      cancelPendingBundleSave(id);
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
          savedCustomArmsRef.current = null;
          setLastPsdImport(null);
          setSection('psd');
        }
      }
    },
    [activeCharacterId, handleSelectCharacter, cancelPendingBundleSave]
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
      let liveSnapshot = sceneSnapshotGetterRef.current
        ? sceneSnapshotGetterRef.current()
        : {
            scene: loadStoredSceneProject(),
            backgroundImageBlob: null,
            cubemapFaceBlobs: undefined,
            audioBlob: null,
            secondaryAudioBlob: null,
          };

      const needsAudioFallback =
        !liveSnapshot.audioBlob && Boolean(liveSnapshot.scene.audioName);
      const needsSecondaryAudioFallback =
        !liveSnapshot.secondaryAudioBlob &&
        Boolean(liveSnapshot.scene.secondaryAudio?.name);
      const needsBgFallback =
        !liveSnapshot.backgroundImageBlob &&
        Boolean(liveSnapshot.scene.background?.imageName);
      const needsCubemapFallback =
        (!liveSnapshot.cubemapFaceBlobs ||
          !Object.values(liveSnapshot.cubemapFaceBlobs).some(Boolean)) &&
        Boolean(
          liveSnapshot.scene.background?.bg360?.cubemapFaceNames &&
            Object.values(liveSnapshot.scene.background.bg360.cubemapFaceNames).some(Boolean)
        );

      if (
        needsAudioFallback ||
        needsSecondaryAudioFallback ||
        needsBgFallback ||
        needsCubemapFallback
      ) {
        const persisted = await loadActiveSceneMedia();
        if (persisted) {
          liveSnapshot = {
            ...liveSnapshot,
            audioBlob:
              liveSnapshot.audioBlob ||
              (persisted.audioBlob &&
              (!persisted.audioName || persisted.audioName === liveSnapshot.scene.audioName)
                ? persisted.audioBlob
                : null),
            secondaryAudioBlob:
              liveSnapshot.secondaryAudioBlob ||
              (persisted.secondaryAudioBlob &&
              (!persisted.secondaryAudioName ||
                persisted.secondaryAudioName === liveSnapshot.scene.secondaryAudio?.name)
                ? persisted.secondaryAudioBlob
                : null),
            backgroundImageBlob:
              liveSnapshot.backgroundImageBlob ||
              (persisted.backgroundImageBlob &&
              (!persisted.backgroundImageName ||
                persisted.backgroundImageName === liveSnapshot.scene.background?.imageName)
                ? persisted.backgroundImageBlob
                : null),
            cubemapFaceBlobs:
              liveSnapshot.cubemapFaceBlobs &&
              Object.values(liveSnapshot.cubemapFaceBlobs).some(Boolean)
                ? liveSnapshot.cubemapFaceBlobs
                : persisted.cubemapFaceBlobs,
          };
        }
      }

      const charName =
        characterList.find((c) => c.id === activeCharacterId)?.name ||
        bundle?.rigDefinition.name ||
        'Personaje';

      const guidePrefix = `${activeCharacterId}:`;
      const overridesByView: Record<string, Record<string, number>> = {};
      for (const [scopeKey, map] of Object.entries(guideWorldOverrides)) {
        if (!scopeKey.startsWith(guidePrefix) || !map) continue;
        const viewKey = scopeKey.slice(guidePrefix.length);
        if (viewKey && Object.keys(map).length > 0) {
          overridesByView[viewKey] = { ...map };
        }
      }
      const studioGuides = {
        visible: showRefGuides,
        ...(Object.keys(overridesByView).length > 0 ? { overridesByView } : {}),
      };

      const customAnimated = animatedGestures.filter((g) => !g.isBuiltIn);
      const additionalCharacters: ArchiveCharacterInput[] = [];
      for (const entry of characterList) {
        if (entry.id === activeCharacterId && bundle) continue;
        const stored = await loadStoredCharacterRecord(entry.id);
        if (!stored) continue;
        additionalCharacters.push({
          id: stored.id,
          name: stored.name,
          sourceName: stored.sourceName,
          updatedAt: stored.updatedAt,
          canvasWidth: stored.canvasWidth,
          canvasHeight: stored.canvasHeight,
          rawLayers: stored.rawLayers,
          layerBlobs: stored.layerBlobs,
          slotMap: stored.slotMap,
          rigDefinition: stored.rigDefinition,
          profile: stored.profile,
        });
      }

      const res = await exportProjectToZipBlob({
        bundle,
        profile,
        characterId: activeCharacterId,
        characterName: charName,
        additionalCharacters,
        scene: liveSnapshot.scene,
        expressionLibrary,
        customAnimatedGestures: customAnimated,
        studioGuides,
        backgroundImageBlob: liveSnapshot.backgroundImageBlob,
        cubemapFaceBlobs: liveSnapshot.cubemapFaceBlobs,
        audioBlob: liveSnapshot.audioBlob,
        secondaryAudioBlob: liveSnapshot.secondaryAudioBlob ?? null,
      });

      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);

      const extras = [
        res.characterCount > 1
          ? `${res.characterCount} personajes (${res.spriteCount} capas)`
          : res.spriteCount > 0
            ? `${res.spriteCount} capas`
            : 'sin personaje',
        res.includesCustomGuides ? 'guías' : null,
        `escena "${liveSnapshot.scene.name}"`,
        `${expressionLibrary.length} expresiones`,
        customAnimated.length > 0 ? `${customAnimated.length} acciones propias` : null,
        res.includesBackground ? 'fondo' : null,
        res.includesAudio ? 'audio' : null,
      ]
        .filter(Boolean)
        .join(' · ');

      const missingAudioWarn =
        liveSnapshot.scene.audioName && !res.includesAudio && !res.audioOmittedReason
          ? ` Aviso: la escena recuerda el audio "${liveSnapshot.scene.audioName}", pero el archivo no estaba cargado; súbelo en Escenas para incluirlo.`
          : '';

      setProjectNotice({
        kind: missingAudioWarn || res.audioOmittedReason ? 'err' : 'ok',
        text: `Proyecto exportado (${res.filename}): ${extras}.${res.audioOmittedReason ? ` ${res.audioOmittedReason}` : ''}${missingAudioWarn}`,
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
    guideWorldOverrides,
    showRefGuides,
  ]);

  const handleExportCharacter = useCallback(
    async (charId: string) => {
      if (characterExportBusyId) return;
      setCharacterExportBusyId(charId);
      try {
        const guidePrefix = `${charId}:`;
        const overridesByView: Record<string, Record<string, number>> = {};
        for (const [scopeKey, map] of Object.entries(guideWorldOverrides)) {
          if (!scopeKey.startsWith(guidePrefix) || !map) continue;
          const viewKey = scopeKey.slice(guidePrefix.length);
          if (viewKey && Object.keys(map).length > 0) {
            overridesByView[viewKey] = { ...map };
          }
        }
        const studioGuides = {
          visible: showRefGuides,
          ...(Object.keys(overridesByView).length > 0 ? { overridesByView } : {}),
        };

        const isActiveLive = Boolean(bundle && charId === activeCharacterId);
        const charName =
          characterList.find((c) => c.id === charId)?.name ||
          (isActiveLive ? bundle?.rigDefinition.name : null) ||
          'Personaje';

        const res = isActiveLive
          ? await exportCharacterToZipBlob({
              bundle: bundle!,
              profile,
              characterId: charId,
              characterName: charName,
              studioGuides,
            })
          : await exportStoredCharacterToZipBlob({
              characterId: charId,
              studioGuides,
            });

        const url = URL.createObjectURL(res.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.filename;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);

        setProjectNotice({
          kind: 'ok',
          text: `Personaje exportado (${res.filename}): ${res.spriteCount} capas${res.includesCustomGuides ? ' · guías' : ''}.`,
        });
      } catch (err) {
        setProjectNotice({
          kind: 'err',
          text:
            err instanceof Error
              ? err.message
              : 'No se pudo exportar el archivo de personaje.',
        });
      } finally {
        setCharacterExportBusyId(null);
      }
    },
    [characterExportBusyId, bundle, activeCharacterId, characterList, profile, guideWorldOverrides, showRefGuides]
  );

  const handleSelectProjectImportFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const format = await detectArchiveFormat(file);
        if (format === 'character') {
          const parsedChar = await parseCharacterArchiveInput(file);
          setPendingCharacterImport({
            fileName: file.name,
            parsed: parsedChar,
            parseError: null,
          });
          return;
        }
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

  const handleSelectCharacterImportFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const format = await detectArchiveFormat(file);
        if (format === 'project') {
          const parsedProj = await parseProjectArchiveInput(file);
          setPendingProjectImport({
            fileName: file.name,
            parsed: parsedProj,
            parseError: null,
          });
          return;
        }
        const parsed = await parseCharacterArchiveInput(file);
        setPendingCharacterImport({
          fileName: file.name,
          parsed,
          parseError: null,
        });
      } catch (err) {
        setPendingCharacterImport({
          fileName: file.name,
          parsed: null,
          parseError:
            err instanceof Error
              ? err.message
              : 'No se pudo leer el archivo de personaje.',
        });
      }
    },
    []
  );

  const handleConfirmCharacterImport = useCallback(
    async (mode: CharacterImportConflictMode) => {
      if (!pendingCharacterImport?.parsed || characterImportBusy) return;
      setCharacterImportBusy(true);
      try {
        if (mode === 'replace_active') {
          cancelPendingBundleSave(activeCharacterId);
        } else {
          await flushAllPendingRigSaves();
        }
        const hydrated = await applyParsedCharacterArchive({
          parsed: pendingCharacterImport.parsed,
          mode,
          currentActiveCharacterId: activeCharacterId,
        });
        setCharacterList(hydrated.characterList);
        resetHistoryState();
        setLastPsdImport(null);

        if (hydrated.studioGuides) {
          if (typeof hydrated.studioGuides.visible === 'boolean') {
            setShowRefGuides(hydrated.studioGuides.visible);
            try {
              localStorage.setItem(
                'studio_ref_guides_on',
                hydrated.studioGuides.visible ? '1' : '0'
              );
            } catch {
              // ignore storage errors
            }
          }
          if (hydrated.studioGuides.overridesByView) {
            setGuideWorldOverrides((prev) => {
              const next = { ...prev };
              for (const [viewKey, guideMap] of Object.entries(
                hydrated.studioGuides!.overridesByView!
              )) {
                next[`${hydrated.characterId}:${viewKey}`] = { ...guideMap };
              }
              try {
                localStorage.setItem('studio_ref_guide_world_v2', JSON.stringify(next));
              } catch {
                // ignore storage errors
              }
              return next;
            });
          }
        }

        cancelPendingBundleSave(hydrated.characterId);
        lastPersistedProfileRef.current = { id: hydrated.characterId, profile: hydrated.profile };
        latestBundleRef.current = hydrated.bundle;
        latestProfileRef.current = hydrated.profile;
        setActiveCharIdState(hydrated.characterId);
        setBundle(hydrated.bundle);
        setProfile(hydrated.profile);
        setExpr((prev) =>
          applyNeutralPoseForView(
            prev,
            hydrated.bundle,
            getDefaultAngleFromCapabilities(hydrated.bundle.capabilities)
          )
        );
        setSelectedSlot((prev) => clampSelectedSlotForBundle(prev, hydrated.bundle));
        setSection((cur) => (cur === 'psd' ? 'studio' : cur));
        setPendingCharacterImport(null);
        setProjectNotice({
          kind: 'ok',
          text:
            mode === 'replace_active'
              ? `Personaje activo reemplazado por "${hydrated.characterName}" (escena intacta).`
              : `Personaje "${hydrated.characterName}" agregado a la biblioteca (escena intacta).`,
        });
      } catch (err) {
        setPendingCharacterImport((prev) =>
          prev
            ? {
                ...prev,
                parseError:
                  err instanceof Error
                    ? err.message
                    : 'Error al importar el personaje.',
              }
            : null
        );
      } finally {
        setCharacterImportBusy(false);
      }
    },
    [
      pendingCharacterImport,
      characterImportBusy,
      activeCharacterId,
      cancelPendingBundleSave,
      flushAllPendingRigSaves,
      resetHistoryState,
    ]
  );

  const handleConfirmProjectImport = useCallback(
    async (mode: ProjectImportConflictMode) => {
      if (!pendingProjectImport?.parsed || projectImportBusy) return;
      setProjectImportBusy(true);
      try {
        if (mode === 'update_current') {
          cancelPendingBundleSave(activeCharacterId);
        } else {
          await flushAllPendingRigSaves();
        }
        const hydrated = await applyParsedProjectArchive({
          parsed: pendingProjectImport.parsed,
          mode,
          currentActiveCharacterId: activeCharacterId,
          existingLibrary: expressionLibrary,
          existingAnimatedLibrary: animatedGestures,
        });

        saveStoredSceneProject(hydrated.scene);
        void replaceAllActiveSceneMedia({
          audioBlob: hydrated.audioBlob,
          audioName: hydrated.scene.audioName || null,
          secondaryAudioBlob: hydrated.secondaryAudioBlob ?? null,
          secondaryAudioName: hydrated.secondaryAudioBlob
            ? (hydrated.scene.secondaryAudio?.name ?? null)
            : null,
          backgroundImageBlob: hydrated.backgroundImageBlob,
          backgroundImageName: hydrated.scene.background?.imageName || null,
          cubemapFaceBlobs: hydrated.cubemapFaceBlobs,
          cubemapFaceNames: hydrated.scene.background?.bg360?.cubemapFaceNames,
        });
        saveGestureLibrary(hydrated.expressionLibrary);
        saveAnimatedGestureLibrary(hydrated.animatedGestures);
        setExpressionLibrary(hydrated.expressionLibrary);
        setAnimatedGestures(hydrated.animatedGestures);
        setCharacterList(hydrated.characterList);
        resetHistoryState();
        setLastPsdImport(null);
        setSceneGestureSession(null);

        if (hydrated.studioGuides) {
          if (typeof hydrated.studioGuides.visible === 'boolean') {
            setShowRefGuides(hydrated.studioGuides.visible);
            try {
              localStorage.setItem(
                'studio_ref_guides_on',
                hydrated.studioGuides.visible ? '1' : '0'
              );
            } catch {
              // ignore storage errors
            }
          }
          if (hydrated.studioGuides.overridesByView) {
            setGuideWorldOverrides((prev) => {
              const next = { ...prev };
              for (const [viewKey, guideMap] of Object.entries(
                hydrated.studioGuides!.overridesByView!
              )) {
                next[`${hydrated.characterId}:${viewKey}`] = { ...guideMap };
              }
              try {
                localStorage.setItem('studio_ref_guide_world_v2', JSON.stringify(next));
              } catch {
                // ignore storage errors
              }
              return next;
            });
          }
        }

        if (hydrated.bundle && hydrated.profile) {
          cancelPendingBundleSave(hydrated.characterId);
          lastPersistedProfileRef.current = { id: hydrated.characterId, profile: hydrated.profile };
          latestBundleRef.current = hydrated.bundle;
          latestProfileRef.current = hydrated.profile;
          setActiveCharIdState(hydrated.characterId);
          setBundle(hydrated.bundle);
          setProfile(hydrated.profile);
          setExpr((prev) =>
            applyNeutralPoseForView(
              prev,
              hydrated.bundle!,
              getDefaultAngleFromCapabilities(hydrated.bundle!.capabilities)
            )
          );
          setSelectedSlot((prev) => clampSelectedSlotForBundle(prev, hydrated.bundle!));
          setSection((cur) => (cur === 'psd' ? 'studio' : cur));
        }

        setExternalSceneLoad((prev) => ({
          seq: (prev?.seq || 0) + 1,
          scene: hydrated.scene,
          backgroundImageBlob: hydrated.backgroundImageBlob,
          cubemapFaceBlobs: hydrated.cubemapFaceBlobs,
          audioBlob: hydrated.audioBlob,
          secondaryAudioBlob: hydrated.secondaryAudioBlob ?? null,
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
    [
      pendingProjectImport,
      projectImportBusy,
      activeCharacterId,
      expressionLibrary,
      animatedGestures,
      cancelPendingBundleSave,
      flushAllPendingRigSaves,
      resetHistoryState,
    ]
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
    const isActingRender = section === 'workshop' && workshopMode === 'acting';
    const hideStageSelection = isActingRender || (inspectorMode === 'groups' && !pickingElbowPivot);
    lastRenderRef.current = paintRigStage(cv, bundle, effectiveExpr, profile, {
      view: effectiveExpr.view,
      zoomMultiplier: zoom,
      panX: pan.x,
      panY: pan.y,
      onionSkinZero: isActingRender ? false : onionSkinZero,
      showGizmo: hideStageSelection ? false : showGizmo,
      selectedSlot: hideStageSelection ? undefined : selectedSlot,
      armEditTarget: hideStageSelection ? undefined : armEditTarget,
      pickingElbowPivot: isActingRender ? false : pickingElbowPivot,
      hideHair: isActingRender ? false : hideHair,
      hiddenSlots: isActingRender ? undefined : hiddenSlots,
    });
  }, [
    bundle,
    section,
    workshopMode,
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
    inspectorMode,
  ]);

  useEffect(() => {
    setHiddenSlots(new Set());
  }, [activeCharacterId]);

  useEffect(() => {
    if (section !== 'studio' && !(section === 'workshop' && workshopMode === 'acting')) return;
    redrawStage();
  }, [section, workshopMode, redrawStage]);

  // ResizeObserver for crisp stage rendering
  useEffect(() => {
    const cv = stageCanvasRef.current;
    if (!cv || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => redrawStage());
    obs.observe(cv);
    return () => obs.disconnect();
  }, [redrawStage]);

  const pushHistorySnapshot = useCallback(
    (snapshot: HistorySnapshot, coalesceKey?: string) => {
      const now = Date.now();
      const shouldCoalesce =
        Boolean(coalesceKey) &&
        lastCoalesceRef.current.key === coalesceKey &&
        now - lastCoalesceRef.current.ts < 450;

      lastCoalesceRef.current = { key: coalesceKey || '', ts: now };

      if (!shouldCoalesce) {
        const withView: HistorySnapshot = snapshot.viewContext
          ? snapshot
          : { ...snapshot, viewContext: { ...latestViewContextRef.current } };
        const nextPast = [...historyPastRef.current.slice(-59), withView];
        historyPastRef.current = nextPast;
        historyFutureRef.current = [];
        setHistoryPast(nextPast);
        setHistoryFuture([]);
      }
    },
    []
  );

  const commitProfileChange = useCallback(
    (updater: (prev: RigPoseProfile) => RigPoseProfile, coalesceKey?: string) => {
      pushHistorySnapshot(
        {
          characterId: latestBundleRef.current?.rigDefinition.id ?? null,
          profile: latestProfileRef.current,
          rigDefinition: latestBundleRef.current?.rigDefinition ?? null,
          viewContext: { ...latestViewContextRef.current },
        },
        coalesceKey
      );
      setProfile((prev) => {
        const next = updater(prev);
        latestProfileRef.current = next;
        return next;
      });
    },
    [pushHistorySnapshot]
  );

  const applyViewOverrideAndRebuildRef = useRef<
    ((nextBundle: RigAssetBundle, opts?: { skipHistory?: boolean; coalesceKey?: string }) => void) | null
  >(null);

  const restoreHistorySnapshot = useCallback(
    (target: HistorySnapshot) => {
      const curBundle = latestBundleRef.current;
      const curCharId = curBundle?.rigDefinition.id ?? null;
      if (target.characterId !== curCharId) {
        return;
      }
      latestProfileRef.current = target.profile;
      setProfile(target.profile);
      if (
        target.rigDefinition &&
        curBundle &&
        target.rigDefinition.id === curBundle.rigDefinition.id &&
        target.rigDefinition !== curBundle.rigDefinition
      ) {
        const rebuilt = rebuildBundleWithDefinition(
          curBundle,
          curBundle.slotMap,
          target.rigDefinition
        );
        applyViewOverrideAndRebuildRef.current?.(rebuilt, { skipHistory: true });
      }
      if (target.viewContext) {
        const vc = target.viewContext;
        setEditAxis(vc.editAxis);
        setEditExtreme(vc.editExtreme);
        setPreviewScope(vc.previewScope);
        setInspectorMode(vc.inspectorMode);
        const targetStudioAxis = mapStudioAxisFromPoseAxis(vc.editAxis);
        const extVal = vc.editExtreme === 'plus1' ? 1 : vc.editExtreme === 'minus1' ? -1 : 0;
        const previewPatch = buildUnifiedAxisPreviewPatch(
          targetStudioAxis,
          extVal,
          vc.previewScope,
          true
        );
        setExpr((prev) => ({
          ...prev,
          ang: vc.ang,
          ...previewPatch,
        }));
      }
    },
    []
  );

  const handleUndo = useCallback(() => {
    const past = historyPastRef.current;
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    const currentSnapshot: HistorySnapshot = {
      characterId: latestBundleRef.current?.rigDefinition.id ?? null,
      profile: latestProfileRef.current,
      rigDefinition: latestBundleRef.current?.rigDefinition ?? null,
      viewContext: { ...latestViewContextRef.current },
    };
    const nextPast = past.slice(0, -1);
    const nextFuture = [currentSnapshot, ...historyFutureRef.current.slice(0, 59)];
    historyPastRef.current = nextPast;
    historyFutureRef.current = nextFuture;
    setHistoryPast(nextPast);
    setHistoryFuture(nextFuture);
    lastCoalesceRef.current = { key: '', ts: 0 };
    restoreHistorySnapshot(previous);
  }, [restoreHistorySnapshot]);

  const handleRedo = useCallback(() => {
    const fut = historyFutureRef.current;
    if (fut.length === 0) return;
    const next = fut[0];
    const currentSnapshot: HistorySnapshot = {
      characterId: latestBundleRef.current?.rigDefinition.id ?? null,
      profile: latestProfileRef.current,
      rigDefinition: latestBundleRef.current?.rigDefinition ?? null,
      viewContext: { ...latestViewContextRef.current },
    };
    const nextPast = [...historyPastRef.current.slice(-59), currentSnapshot];
    const nextFuture = fut.slice(1);
    historyPastRef.current = nextPast;
    historyFutureRef.current = nextFuture;
    setHistoryPast(nextPast);
    setHistoryFuture(nextFuture);
    lastCoalesceRef.current = { key: '', ts: 0 };
    restoreHistorySnapshot(next);
  }, [restoreHistorySnapshot]);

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
  }, []);

  const navigateSection = useCallback((nextSection: TopSection) => {
    if (nextSection !== 'scene') {
      setSceneGestureSession(null);
    }
    if (nextSection !== 'studio') {
      setTurntablePlaying(false);
    }
    if (nextSection === 'workshop') {
      setMobilePanel((cur) => (cur === 'layers' ? 'canvas' : cur));
    }
    setMobileSheetExpanded(false);
    setSection(nextSection);
  }, []);

  const handleStartSceneGestureEdit = useCallback((req: SceneGestureEditRequest) => {
    setTurntablePlaying(false);
    setSceneGestureSession(req);
  }, []);

  const handleCancelSceneGestureEdit = useCallback(() => {
    setSceneGestureSession(null);
  }, []);

  const handleCommitSceneGestureEdit = useCallback(
    (
      mode: 'save_scene' | 'save_library',
      savedGesture: GestureAction,
      targetBeatId?: string,
      sourceSceneGestureId?: string
    ) => {
      if (mode === 'save_library') {
        handleUpsertLibraryItem(savedGesture);
      }
      setSceneCommitSignal({
        nonce: Date.now(),
        action: mode,
        gesture: savedGesture,
        targetBeatId,
        sourceSceneGestureId,
      });
      setSceneGestureSession(null);
    },
    [handleUpsertLibraryItem]
  );

  const handleRevertSceneGestureEdit = useCallback(
    (gesture: GestureAction, targetBeatId?: string) => {
      setSceneCommitSignal({
        nonce: Date.now(),
        action: 'revert',
        gesture,
        targetBeatId,
      });
      setSceneGestureSession(null);
    },
    []
  );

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

  const getCurrentAxisMagnitude = (axis: PoseAxis): number => {
    if (axis === 'yaw') return expr.yaw;
    if (axis === 'pitch') return expr.pitch;
    if (axis === 'bodyPitch') return expr.bodyPitch ?? 0;
    return expr.bodyTurn;
  };

  const getCurrentUnifiedMagnitude = (axis: StudioAxis, scope: StudioPreviewScope): number => {
    if (axis === 'yaw') {
      if (scope === 'head') return expr.yaw;
      if (scope === 'body') return expr.bodyTurn;
      return Math.abs(expr.yaw) >= Math.abs(expr.bodyTurn) ? expr.yaw : expr.bodyTurn;
    }
    const bp = expr.bodyPitch ?? 0;
    if (scope === 'head') return expr.pitch;
    if (scope === 'body') return bp;
    return Math.abs(expr.pitch) >= Math.abs(bp) ? expr.pitch : bp;
  };

  const resolveExtremeFallback = (ext: KeyExtreme) =>
    ext === 'plus1' ? 1 : ext === 'minus1' ? -1 : 0;

  const handleAxisChange = (nextAxis: PoseAxis) => {
    setTurntablePlaying(false);
    setEditAxis(nextAxis);
    setAutoRigNotice(null);
    const curNextVal = getCurrentAxisMagnitude(nextAxis);
    const curPrevVal = getCurrentAxisMagnitude(editAxis);
    const val =
      Math.abs(curNextVal) > 0.01
        ? curNextVal
        : Math.abs(curPrevVal) > 0.01
          ? curPrevVal
          : resolveExtremeFallback(editExtreme);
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

  const withStudioArmLockPatch = (
    nextExtreme: KeyExtreme,
    basePatch: Partial<ExpressionState>
  ): Partial<ExpressionState> => {
    if (!bundle) return basePatch;
    if (nextExtreme === 'zero') {
      if (savedCustomArmsRef.current) {
        const saved = savedCustomArmsRef.current;
        savedCustomArmsRef.current = null;
        const clampedSaved = clampExpressionForBundle(
          {
            ...expr,
            ...basePatch,
            armR: saved.armR,
            armL: saved.armL,
            forearmRotR: saved.forearmRotR,
            forearmRotL: saved.forearmRotL,
          },
          bundle
        );
        return {
          ...basePatch,
          armR: clampedSaved.armR,
          armL: clampedSaved.armL,
          forearmRotR: clampedSaved.forearmRotR,
          forearmRotL: clampedSaved.forearmRotL,
        };
      }
      return basePatch;
    }
    if (studioLockRestingArms) {
      if (!savedCustomArmsRef.current) {
        savedCustomArmsRef.current = {
          armR: expr.armR,
          armL: expr.armL,
          forearmRotR: expr.forearmRotR ?? 0,
          forearmRotL: expr.forearmRotL ?? 0,
        };
      }
      const restArms = resolveStudioRestingArmsForView(bundle.capabilities, expr.ang);
      return {
        ...basePatch,
        armR: restArms.armR,
        armL: restArms.armL,
        forearmRotR: 0,
        forearmRotL: 0,
      };
    }
    return basePatch;
  };

  const snapToKeyExtreme = (axis: PoseAxis, extreme: KeyExtreme) => {
    setTurntablePlaying(false);
    setEditAxis(axis);
    setEditExtreme(extreme);
    setAutoRigNotice(null);
    const val = extreme === 'plus1' ? 1 : extreme === 'minus1' ? -1 : 0;
    const basePatch = buildAxisPreviewPatch(axis, val, isolateAxisPreview);
    updateExpr(withStudioArmLockPatch(extreme, basePatch));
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
    const nextAxisVal = getCurrentUnifiedMagnitude(nextStudioAxis, previewScope);
    const prevAxisVal = getCurrentUnifiedMagnitude(studioAxis, previewScope);
    const val =
      Math.abs(nextAxisVal) > 0.01
        ? nextAxisVal
        : Math.abs(prevAxisVal) > 0.01
          ? prevAxisVal
          : resolveExtremeFallback(editExtreme);
    updateExpr(buildUnifiedAxisPreviewPatch(nextStudioAxis, val, previewScope, isolateAxisPreview));
  };

  const handleStudioExtremeChange = (nextExtreme: KeyExtreme) => {
    setTurntablePlaying(false);
    setEditExtreme(nextExtreme);
    setAutoRigNotice(null);
    const val = nextExtreme === 'plus1' ? 1 : nextExtreme === 'minus1' ? -1 : 0;
    const basePatch = buildUnifiedAxisPreviewPatch(studioAxis, val, previewScope, isolateAxisPreview);
    updateExpr(withStudioArmLockPatch(nextExtreme, basePatch));
  };

  const handleToggleStudioLockRestingArms = useCallback(() => {
    setStudioLockRestingArms((prevLock) => {
      const nextLock = !prevLock;
      if (bundle) {
        if (nextLock && (editExtreme === 'minus1' || editExtreme === 'plus1')) {
          const restArms = resolveStudioRestingArmsForView(bundle.capabilities, expr.ang);
          setExpr((prevExpr) => {
            if (!savedCustomArmsRef.current) {
              savedCustomArmsRef.current = {
                armR: prevExpr.armR,
                armL: prevExpr.armL,
                forearmRotR: prevExpr.forearmRotR ?? 0,
                forearmRotL: prevExpr.forearmRotL ?? 0,
              };
            }
            return clampExpressionForBundle(
              {
                ...prevExpr,
                armR: restArms.armR,
                armL: restArms.armL,
                forearmRotR: 0,
                forearmRotL: 0,
              },
              bundle
            );
          });
        } else if (!nextLock && savedCustomArmsRef.current) {
          const saved = savedCustomArmsRef.current;
          savedCustomArmsRef.current = null;
          setExpr((prevExpr) =>
            clampExpressionForBundle(
              {
                ...prevExpr,
                armR: saved.armR,
                armL: saved.armL,
                forearmRotR: saved.forearmRotR,
                forearmRotL: saved.forearmRotL,
              },
              bundle
            )
          );
        }
      }
      return nextLock;
    });
  }, [bundle, editExtreme, expr.ang]);

  const handlePreviewScopeChange = (nextScope: StudioPreviewScope) => {
    setTurntablePlaying(false);
    setPreviewScope(nextScope);
    const curVal = getCurrentUnifiedMagnitude(studioAxis, previewScope);
    const val = Math.abs(curVal) > 0.01 ? curVal : resolveExtremeFallback(editExtreme);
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

  const handleApplyStudioGroupDelta = (
    group: StudioGroupDescriptor,
    delta: GroupAxisDeltaInput
  ) => {
    const val = editExtreme === 'plus1' ? 1 : editExtreme === 'minus1' ? -1 : 0;
    setTurntablePlaying(false);
    updateExpr(buildUnifiedAxisPreviewPatch(studioAxis, val, previewScope, isolateAxisPreview));
    const coalesceKey = `${expr.ang}:group:${studioAxis}:${editExtreme}:${group.id}`;
    const enrichedDelta: GroupAxisDeltaInput = bundle
      ? {
          ...delta,
          bundle,
          ...((group.id === 'headFace' || (group.id as string) === 'headBase') &&
          delta.scaleFactor !== undefined
            ? {
                slotSourceBounds: Object.fromEntries(
                  Object.entries(lastRenderRef.current.slotBoxes)
                    .filter(([, info]) => Boolean(info?.sourceBounds))
                    .map(([slotId, info]) => [slotId, info!.sourceBounds])
                ),
              }
            : {}),
        }
      : delta;
    commitProfileChange(
      (prev) =>
        applyGroupDeltaToProfile(
          prev,
          group,
          expr.ang,
          studioAxis,
          editExtreme,
          enrichedDelta,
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
    commitProfileChange(
      (prev) => updateBodyPitchCervicalAdjustInProfile(prev, expr.ang, extreme, patch),
      coalesceKey
    );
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

  const handleToggleRefGuides = () => {
    setShowRefGuides((prev) => {
      const next = !prev;
      if (!next) setGuidesEditable(false);
      try {
        localStorage.setItem('studio_ref_guides_on', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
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

  // Anchor Studio guide lines to the real Pose-0 rendered layer bounds of the reference view
  // (or active view when comparator is closed), matching the Model Sheet pixel-for-pixel.
  const guideAnchorAng: HeadAngle =
    compareEnabled && availableAngles.includes(referenceAng) ? referenceAng : expr.ang;
  const guideScopeKey = `${activeCharacterId}:${guideAnchorAng}`;
  const poseZeroGuideSig = useMemo(() => {
    const hz = getHeadAxisKeys(profile, guideAnchorAng, 'yaw').zero;
    const bz = getBodyPoseKeys(profile, guideAnchorAng).zero;
    const pack = (t?: LayerKeyTransform) =>
      t ? `${t.dy.toFixed(1)},${t.scaleY.toFixed(3)}` : '';
    return [
      pack(hz?.headBase),
      pack(hz?.frontHair),
      pack(hz?.nearEye),
      pack(hz?.farEye),
      pack(bz?.torso),
      pack(bz?.legs),
    ].join('|');
  }, [profile, guideAnchorAng]);

  const autoWorldGuides = useMemo<StudioGuideLine[]>(() => {
    if (!showRefGuides || !bundle) return [];
    const { guides } = computeWorldProportionGuides(bundle, profile, guideAnchorAng);
    return guides.map((g) => ({
      id: g.id,
      label: g.label,
      yWorld: g.yWorld,
      color: getGuideLineColor(g.id),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showRefGuides, bundle, guideAnchorAng, poseZeroGuideSig]);

  const resolvedWorldGuides = useMemo<StudioGuideLine[]>(() => {
    const ov = guideWorldOverrides[guideScopeKey];
    if (!ov) return autoWorldGuides;
    return autoWorldGuides.map((g) =>
      typeof ov[g.id] === 'number' && Number.isFinite(ov[g.id])
        ? { ...g, yWorld: ov[g.id], isCustom: true }
        : g
    );
  }, [autoWorldGuides, guideWorldOverrides, guideScopeKey]);

  const handleChangeGuideWorldY = (id: string, nextYWorld: number) => {
    setGuideWorldOverrides((prev) => {
      const next = {
        ...prev,
        [guideScopeKey]: {
          ...(prev[guideScopeKey] || {}),
          [id]: nextYWorld,
        },
      };
      try {
        localStorage.setItem('studio_ref_guide_world_v2', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleResetGuideLines = () => {
    setGuideWorldOverrides((prev) => {
      if (!prev[guideScopeKey]) return prev;
      const next = { ...prev };
      delete next[guideScopeKey];
      try {
        localStorage.setItem('studio_ref_guide_world_v2', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleSwitchViewAngle = useCallback(
    (angOption: HeadAngle) => {
      if (!bundle) return;
      setPickingElbowPivot(false);
      elbowDragRef.current = false;
      if (layerDragRef.current) layerDragRef.current.active = false;
      if (prePickArmEditTargetRef.current) {
        setArmEditTarget(prePickArmEditTargetRef.current);
        prePickArmEditTargetRef.current = null;
      }
      setAutoRigNotice(null);
      setExpr((prev) => {
        const nextClamped = clampExpressionForBundle({ ...prev, ang: angOption }, bundle);
        if (prev.ang === angOption) return nextClamped;
        savedCustomArmsRef.current = null;
        const restArms = resolveStudioRestingArmsForView(bundle.capabilities, angOption);
        return clampExpressionForBundle(
          {
            ...nextClamped,
            armR: restArms.armR,
            armL: restArms.armL,
            forearmRotR: 0,
            forearmRotL: 0,
          },
          bundle
        );
      });
      setReferenceAng((curRef) => {
        if (curRef !== angOption && availableAngles.includes(curRef)) return curRef;
        return availableAngles.find((a) => a !== angOption) || angOption;
      });
    },
    [bundle, availableAngles]
  );

  const handleToggleCompareView = useCallback(() => {
    setCompareEnabled((prev) => {
      const next = !prev;
      if (next) {
        setReferenceAng((curRef) => {
          if (curRef !== expr.ang && availableAngles.includes(curRef)) return curRef;
          return availableAngles.find((a) => a !== expr.ang) || expr.ang;
        });
      }
      return next;
    });
  }, [expr.ang, availableAngles]);

  const handleSwapReferenceView = useCallback(() => {
    if (!bundle) return;
    const prevActive = expr.ang;
    const targetActive = availableAngles.includes(referenceAng)
      ? referenceAng
      : availableAngles.find((a) => a !== prevActive) || prevActive;
    if (targetActive === prevActive) return;
    setExpr((prev) => {
      const nextClamped = clampExpressionForBundle({ ...prev, ang: targetActive }, bundle);
      savedCustomArmsRef.current = null;
      const restArms = resolveStudioRestingArmsForView(bundle.capabilities, targetActive);
      return clampExpressionForBundle(
        {
          ...nextClamped,
          armR: restArms.armR,
          armL: restArms.armL,
          forearmRotR: 0,
          forearmRotL: 0,
        },
        bundle
      );
    });
    setReferenceAng(prevActive);
  }, [bundle, expr.ang, referenceAng, availableAngles]);

  const clampExprForReferenceAngle = useCallback(
    (baseExpr: ExpressionState, targetAng: HeadAngle) => {
      if (!bundle) return baseExpr;
      const restArms = resolveStudioRestingArmsForView(bundle.capabilities, targetAng);
      return clampExpressionForBundle(
        {
          ...baseExpr,
          ang: targetAng,
          flipX: false,
          armR: restArms.armR,
          armL: restArms.armL,
          forearmRotR: 0,
          forearmRotL: 0,
        },
        bundle
      );
    },
    [bundle]
  );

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
    const filteredR = caps ? filterArmPosesForView(caps, 'Right', expr.ang) : [];
    const filteredL = caps ? filterArmPosesForView(caps, 'Left', expr.ang) : [];
    const armsR =
      filteredR.length > 0
        ? filteredR.map((a) => a.id)
        : isLegacy
          ? expr.ang === 'q3'
            ? ['B.rest', 'B.palm', 'B.point']
            : ['B.rest', 'B.palm', 'B.point', 'F.rest', 'F.palm', 'F.waist']
          : [];
    const armsL =
      filteredL.length > 0
        ? filteredL.map((a) => a.id)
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
    (
      nextBundle: RigAssetBundle,
      options?: { skipHistory?: boolean; coalesceKey?: string }
    ) => {
      const prevBundle = latestBundleRef.current;
      if (
        !options?.skipHistory &&
        prevBundle &&
        prevBundle.rigDefinition.id === nextBundle.rigDefinition.id &&
        prevBundle.rigDefinition !== nextBundle.rigDefinition
      ) {
        pushHistorySnapshot(
          {
            characterId: prevBundle.rigDefinition.id,
            profile: latestProfileRef.current,
            rigDefinition: prevBundle.rigDefinition,
            viewContext: { ...latestViewContextRef.current },
          },
          options?.coalesceKey
        );
      }
      const assetsUnchanged = Boolean(
        prevBundle &&
          prevBundle.rigDefinition.id === nextBundle.rigDefinition.id &&
          prevBundle.rawImages === nextBundle.rawImages &&
          prevBundle.rawLayers === nextBundle.rawLayers
      );
      latestBundleRef.current = nextBundle;
      setBundle(nextBundle);
      setExpr((prev) => clampExpressionForBundle(prev, nextBundle));
      if (activeCharacterId && nextBundle.rigDefinition.id === activeCharacterId) {
        const prevPending = pendingBundleSaveRef.current;
        pendingBundleSaveRef.current = {
          id: activeCharacterId,
          bundle: nextBundle,
          assetsUnchanged:
            prevPending && prevPending.id === activeCharacterId
              ? prevPending.assetsUnchanged && assetsUnchanged
              : assetsUnchanged,
        };
        bundleSaveSeqRef.current += 1;
        if (bundleSaveTimerRef.current !== null) {
          window.clearTimeout(bundleSaveTimerRef.current);
        }
        bundleSaveTimerRef.current = window.setTimeout(() => {
          void flushPendingBundleSave();
        }, 300);
      }
    },
    [activeCharacterId, flushPendingBundleSave, pushHistorySnapshot]
  );
  applyViewOverrideAndRebuildRef.current = applyViewOverrideAndRebuild;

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
      applyViewOverrideAndRebuild(nextBundle, { coalesceKey: 'rig:variantNote' });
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
      applyViewOverrideAndRebuild(nextBundle, { coalesceKey: 'rig:armConfig' });
    },
    [bundle, applyViewOverrideAndRebuild]
  );

  const handleUpdateFacialRigRules = useCallback(
    (patch: Partial<FacialRigRules>) => {
      if (!bundle) return;
      const nextRules: FacialRigRules = {
        ...(bundle.rigDefinition.facialRigRules || {}),
        ...patch,
      };
      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: {
          ...bundle.rigDefinition,
          facialRigRules: nextRules,
        },
      };
      applyViewOverrideAndRebuild(nextBundle, { coalesceKey: 'rig:facial' });
    },
    [bundle, applyViewOverrideAndRebuild]
  );

  const handleUpdateShadowRigRules = useCallback(
    (patch: Partial<ShadowRigRules>) => {
      if (!bundle) return;
      const prevRules = bundle.rigDefinition.shadowRigRules || {};
      const nextRules: ShadowRigRules = {
        ...prevRules,
        ...patch,
        ...(patch.torsoShadowOffsetXByView
          ? {
              torsoShadowOffsetXByView: {
                ...(prevRules.torsoShadowOffsetXByView || {}),
                ...patch.torsoShadowOffsetXByView,
              },
            }
          : {}),
      };
      const nextBundle: RigAssetBundle = {
        ...bundle,
        rigDefinition: {
          ...bundle.rigDefinition,
          shadowRigRules: nextRules,
        },
      };
      applyViewOverrideAndRebuild(nextBundle, { coalesceKey: 'rig:shadow' });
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
      applyViewOverrideAndRebuild(nextBundle, { coalesceKey: 'rig:turnCalib' });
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
      const expectedDefId = bundle.rigDefinition.id;
      const targetAng = expr.ang;
      const { overrideKey, node } = selectedOutlinerMapping;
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

      const freshBundle = latestBundleRef.current;
      if (!freshBundle || freshBundle.rigDefinition.id !== expectedDefId) return;

      const isFullCanvas =
        img.naturalWidth === freshBundle.canvasWidth &&
        img.naturalHeight === freshBundle.canvasHeight;
      const anchorX = isFullCanvas
        ? 0
        : node
          ? Math.round(node.x + (node.w - img.naturalWidth) * 0.5)
          : Math.round((freshBundle.canvasWidth - img.naturalWidth) * 0.5);
      const anchorY = isFullCanvas
        ? 0
        : node
          ? Math.round(node.y + (node.h - img.naturalHeight) * 0.5)
          : Math.round((freshBundle.canvasHeight - img.naturalHeight) * 0.35);

      const swapKey = `CustomSwap/${targetAng}/${overrideKey}/${Date.now()}`;
      const centerOff = freshBundle.rigDefinition.viewAnchors.centerOffsetX || 0;
      const nextRawLayers = {
        ...freshBundle.rawLayers,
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
        ...freshBundle.rawImages,
        [swapKey]: img,
      };
      const nextDef = {
        ...freshBundle.rigDefinition,
        viewOverrides: {
          ...(freshBundle.rigDefinition.viewOverrides || {}),
          [targetAng]: {
            ...(freshBundle.rigDefinition.viewOverrides?.[targetAng] || {}),
            [overrideKey]: {
              sourceRawPath: swapKey,
              isPngSwap: true,
            },
          },
        },
      };
      const updatedBundle: RigAssetBundle = {
        ...freshBundle,
        rawLayers: nextRawLayers,
        rawImages: nextRawImages,
      };
      const rebuilt = rebuildBundleWithDefinition(updatedBundle, freshBundle.slotMap, nextDef);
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
      const expectedDefId = bundle.rigDefinition.id;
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

      const freshBundle = latestBundleRef.current;
      if (!freshBundle || freshBundle.rigDefinition.id !== expectedDefId) return;

      const comboId = `custom_arm:${context.side}:${context.pass}:${Date.now().toString(36)}`;
      const poseRuleKey = getArmPoseRuleKey(context.side, comboId);
      const cleanStem = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
      const forearmPath = `CustomArmPng/${context.side}/${context.pass}/${Date.now()}_${cleanStem}`;
      const upperNode =
        freshBundle.nodes[context.upperArmPath] ||
        freshBundle.nodes[`Frt/${context.upperArmPath}`] ||
        freshBundle.nodes[`Aren/${context.upperArmPath}`];
      const isFullCanvas =
        img.naturalWidth === freshBundle.canvasWidth &&
        img.naturalHeight === freshBundle.canvasHeight;
      const anchorX = isFullCanvas
        ? 0
        : upperNode
          ? Math.round(upperNode.x + (upperNode.w - img.naturalWidth) * 0.5)
          : Math.round((freshBundle.canvasWidth - img.naturalWidth) * 0.5);
      const anchorY = isFullCanvas
        ? 0
        : upperNode
          ? Math.round(upperNode.y + upperNode.h * 0.72)
          : Math.round((freshBundle.canvasHeight - img.naturalHeight) * 0.45);
      const centerOff = freshBundle.rigDefinition.viewAnchors.centerOffsetX || 0;

      const updatedBundle: RigAssetBundle = {
        ...freshBundle,
        rawLayers: {
          ...freshBundle.rawLayers,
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
          ...freshBundle.rawImages,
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
      const cfg = freshBundle.rigDefinition.armRigConfig || {};
      const nextDef: RigDefinition = {
        ...freshBundle.rigDefinition,
        customArmCombinations: [
          ...(freshBundle.rigDefinition.customArmCombinations || []),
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
      const rebuilt = rebuildBundleWithDefinition(updatedBundle, freshBundle.slotMap, nextDef);
      applyViewOverrideAndRebuild(rebuilt);
      updateExpr(
        context.side === 'Right'
          ? { armR: comboId as ArmPoseCode }
          : { armL: comboId as ArmPoseCode }
      );
      setArmEditTarget('forearm');
    },
    [bundle, applyViewOverrideAndRebuild, updateExpr]
  );

  const handleDeleteCustomArmCombination = useCallback(
    (comboId: string, side: 'Right' | 'Left') => {
      if (!bundle) return;
      const poseRuleKey = getArmPoseRuleKey(side, comboId);
      const nextCombos = (bundle.rigDefinition.customArmCombinations || []).filter(
        (c) => c.id !== comboId
      );
      const prevCfg = bundle.rigDefinition.armRigConfig;
      let nextCfg: ArmRigConfig | undefined = prevCfg;
      if (prevCfg) {
        let nextLinks = prevCfg.forearmLinks;
        if (nextLinks && poseRuleKey in nextLinks) {
          nextLinks = { ...nextLinks };
          delete nextLinks[poseRuleKey];
        }
        let nextViews = prevCfg.forearmTransformsByView;
        if (nextViews) {
          let changedViews = false;
          const copiedViews: NonNullable<ArmRigConfig['forearmTransformsByView']> = {};
          for (const [viewKey, viewMap] of Object.entries(nextViews)) {
            if (viewMap && poseRuleKey in viewMap) {
              changedViews = true;
              const cleanedView = { ...viewMap };
              delete cleanedView[poseRuleKey];
              if (Object.keys(cleanedView).length > 0) {
                copiedViews[viewKey as HeadAngle] = cleanedView;
              }
            } else if (viewMap) {
              copiedViews[viewKey as HeadAngle] = viewMap;
            }
          }
          if (changedViews) {
            nextViews = Object.keys(copiedViews).length > 0 ? copiedViews : undefined;
          }
        }
        nextCfg = {
          ...prevCfg,
          ...(nextLinks && Object.keys(nextLinks).length > 0 ? { forearmLinks: nextLinks } : { forearmLinks: undefined }),
          ...(nextViews ? { forearmTransformsByView: nextViews } : { forearmTransformsByView: undefined }),
        };
      }
      const nextDef: RigDefinition = {
        ...bundle.rigDefinition,
        customArmCombinations: nextCombos,
        ...(nextCfg ? { armRigConfig: nextCfg } : {}),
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

  const handleStartPickingElbowPivot = useCallback(
    (side: 'Right' | 'Left') => {
      const targetSlot: 'armRight' | 'armLeft' = side === 'Left' ? 'armLeft' : 'armRight';
      if (pickingElbowPivot && selectedSlot === targetSlot) {
        setPickingElbowPivot(false);
        elbowDragRef.current = false;
        if (prePickArmEditTargetRef.current) {
          setArmEditTarget(prePickArmEditTargetRef.current);
          prePickArmEditTargetRef.current = null;
        }
        return;
      }
      if (!pickingElbowPivot) {
        prePickArmEditTargetRef.current = armEditTarget;
      }
      setSelectedSlot(targetSlot);
      setArmEditTarget('forearm');
      setPickingElbowPivot(true);
    },
    [pickingElbowPivot, selectedSlot, armEditTarget]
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
      Boolean(expr.flipX),
      expr.ang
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
    if (section !== 'studio') return;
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
      if (!additive && e.button === 0 && !(editExtreme === 'zero' && lockZeroDrag)) {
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
      if (section !== 'studio') return;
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
        if (!(editExtreme === 'zero' && lockZeroDrag)) {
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
    'Sin personaje (Montaje)';

  const hasExistingProjectData = Boolean(
    bundle ||
      characterList.length > 0 ||
      (typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(SCENE_STORAGE_KEY)))
  );

  return (
    <div className="min-h-dvh h-dvh lg:h-screen flex flex-col bg-md-surface text-md-on-surface overflow-hidden">
      {/* Top Navigation Bar — Compact on Mobile (< lg), Full 3-Zone M3 Header on Desktop */}
      <header
        className={`${
          (section === 'studio' || (section === 'workshop' && workshopMode === 'acting')) &&
          mobilePanel !== 'canvas'
            ? 'hidden lg:flex'
            : 'flex'
        } h-[52px] lg:h-14 shrink-0 px-3 lg:px-5 pt-safe border-b border-md-outline-variant bg-md-surface-low items-center justify-between gap-2 lg:gap-4`}
      >
        <div className="flex items-center gap-2 lg:gap-2.5 min-w-0 shrink">
          <button
            type="button"
            onClick={() => navigateSection(bundle ? 'studio' : 'psd')}
            className="font-display text-sm sm:text-base font-bold tracking-tight text-md-on-surface whitespace-nowrap shrink-0 cursor-pointer"
          >
            Rig Studio 2D
          </button>

          {/* Multi-Character Switcher */}
          <div className="relative min-w-0" ref={charMenuRef}>
            <button
              type="button"
              onClick={() => setCharDropdownOpen((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 lg:py-1 text-xs rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface md-elevation-1 transition-all cursor-pointer whitespace-nowrap min-h-[36px] lg:min-h-0"
              title="Cambiar personaje activo o importar uno nuevo desde PSD"
            >
              <Users className="w-3.5 h-3.5 text-md-primary shrink-0" />
              <span className="max-w-[100px] sm:max-w-[140px] truncate font-medium">{activeCharacterLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 text-md-on-surface-variant shrink-0" />
            </button>

            {charDropdownOpen && (
              <div className="absolute left-0 top-full mt-2 w-68 rounded-2xl border border-md-outline-variant/60 bg-md-surface-high md-elevation-3 z-50 overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-md-outline-variant/60 text-[11px] font-medium tracking-wide text-md-on-surface-variant">
                  Biblioteca de personajes ({characterList.length})
                </div>
                <div className="max-h-60 overflow-y-auto studio-scroll divide-y divide-md-outline-variant/60">
                  {characterList.length === 0 ? (
                    <div className="px-3.5 py-3 text-[11px] text-md-on-surface-variant">
                      Todavía no hay personajes guardados. Importa un archivo .PSD para comenzar.
                    </div>
                  ) : (
                    characterList.map((char) => {
                      const isActive = char.id === activeCharacterId;
                      return (
                        <div
                          key={char.id}
                          className={`flex items-center justify-between gap-2 px-3.5 py-2 text-xs transition-colors ${
                            isActive
                              ? 'bg-md-secondary-container text-md-on-secondary-container'
                              : 'text-md-on-surface hover:bg-md-surface-highest'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectCharacter(char.id)}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="font-medium truncate">{char.name}</div>
                            <div className="text-[11px] text-md-on-surface-variant truncate font-mono tabular-nums">
                              {char.canvasWidth}×{char.canvasHeight}
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={characterExportBusyId === char.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              setCharDropdownOpen(false);
                              void handleExportCharacter(char.id);
                            }}
                            title="Exportar este personaje independiente (.rigchar.zip)"
                            className="p-1.5 rounded-full text-md-on-surface-variant hover:text-md-primary hover:bg-md-surface-highest disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCharacter(char.id);
                            }}
                            title="Eliminar personaje guardado"
                            className="p-1.5 rounded-full text-md-on-surface-variant hover:text-md-on-error-container hover:bg-md-error-container transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="grid grid-cols-2 border-t border-md-outline-variant/60 bg-md-surface-container divide-x divide-md-outline-variant/60">
                  <button
                    type="button"
                    onClick={() => {
                      setCharDropdownOpen(false);
                      navigateSection('psd');
                    }}
                    className="px-2.5 py-2.5 hover:bg-md-surface-highest text-[11px] font-medium text-md-primary flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Nuevo (PSD)</span>
                  </button>
                  <button
                    type="button"
                    disabled={characterImportBusy}
                    onClick={() => {
                      setCharDropdownOpen(false);
                      characterImportInputRef.current?.click();
                    }}
                    className="px-2.5 py-2.5 hover:bg-md-surface-highest text-[11px] font-medium text-md-primary flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>Importar</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Single-file Portable Project Export & Import (desktop top bar; mobile uses Menu sheet) */}
          <div className="hidden lg:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={projectExportBusy || (!bundle && characterList.length === 0)}
              onClick={handleExportProject}
              title="Exportar proyecto completo (.rigproj.zip): personaje, guías, actuaciones/fichas, escena completa y audio"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-md-primary shrink-0" />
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-md-primary shrink-0" />
              <span>
                Importar<span className="hidden xl:inline"> proyecto</span>
              </span>
            </button>

            <input
              ref={projectImportInputRef}
              type="file"
              accept=".zip,.rigproj.zip,.rigchar.zip,application/zip"
              className="hidden"
              onChange={handleSelectProjectImportFile}
            />
            <input
              ref={characterImportInputRef}
              type="file"
              accept=".zip,.rigchar.zip,.rigproj.zip,application/zip"
              className="hidden"
              onChange={handleSelectCharacterImportFile}
            />
          </div>
        </div>

        {/* M3 Primary Tabs */}
        <nav className="hidden lg:flex h-full items-center gap-1 text-xs font-medium">
          {(
            [
              ['psd', 'Montaje'],
              ['studio', 'Estudio'],
              ['workshop', 'Actuación y Ficha'],
              ['scene', 'Escenas'],
            ] as const
          ).map(([id, label]) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigateSection(id)}
                className={`relative h-full inline-flex items-center px-3.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded-t-xl hover:bg-md-surface-high/60 ${
                  active
                    ? 'text-md-primary font-semibold'
                    : 'text-md-on-surface-variant hover:text-md-on-surface'
                }`}
              >
                <span>{label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-3 right-3 h-[3px] rounded-t-full bg-md-primary"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
          <div className="hidden sm:flex">
            <PWAInstallButton variant="header" />
          </div>
          {(section === 'studio' || (section === 'workshop' && workshopMode === 'acting')) && (
            <button
              type="button"
              onClick={() => setShowStudioShortcuts(true)}
              title="Atajos de Estudio y Actuación"
              aria-label="Atajos de Estudio y Actuación"
              className="hidden lg:inline-flex items-center justify-center p-2 rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface-variant hover:text-md-on-surface transition-colors cursor-pointer shrink-0"
            >
              <Keyboard className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={toggleThemeMode}
            title={themeMode === 'dark' ? 'Cambiar a Modo Claro' : 'Cambiar a Dark Studio'}
            aria-label={themeMode === 'dark' ? 'Cambiar a Modo Claro' : 'Cambiar a Dark Studio'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] lg:min-h-0"
          >
            {themeMode === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-md-warning shrink-0" />
                <span className="hidden xl:inline">Modo Claro</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-md-primary shrink-0" />
                <span className="hidden xl:inline">Dark Studio</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => navigateSection('export')}
            className="hidden lg:inline-flex px-4 py-1.5 text-xs font-medium rounded-full bg-md-primary hover:brightness-110 text-md-on-primary md-elevation-1 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Exportar Pose JSON
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Abrir menú"
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-md-surface-container text-md-on-surface hover:bg-md-surface-high active:scale-95 transition-transform cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Navigation & Project Drawer (< lg) */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end bg-md-scrim backdrop-blur-xs">
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setMobileNavOpen(false)}
            className="flex-1 w-full cursor-default"
          />
          <div className="bg-md-surface-high border-t border-md-outline-variant rounded-t-3xl px-4 pt-3 pb-safe max-h-[82dvh] overflow-y-auto studio-scroll shadow-2xl">
            <div className="w-10 h-1.5 bg-md-outline/50 rounded-full mx-auto mb-3" />
            <div className="flex items-center justify-between mb-2">
              <span className="font-display text-sm font-semibold text-md-on-surface">Secciones y Proyecto</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Cerrar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-highest cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="divide-y divide-md-outline-variant">
              {(
                [
                  ['psd', 'Montaje'],
                  ['studio', 'Estudio'],
                  ['workshop', 'Actuación y Ficha'],
                  ['scene', 'Escenas'],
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
                    section === id
                      ? 'bg-md-secondary-container text-md-on-secondary-container'
                      : 'text-md-on-surface hover:bg-md-surface-highest'
                  }`}
                >
                  <span>{label}</span>
                  {section === id && <Check className="w-4 h-4 text-md-primary" />}
                </button>
              ))}
            </div>
            <div className="mt-4 pt-3 border-t border-md-outline-variant space-y-2 pb-4">
              <button
                type="button"
                onClick={toggleThemeMode}
                className="w-full min-h-[44px] inline-flex items-center justify-between px-3.5 text-xs font-medium rounded-xl border border-md-outline-variant bg-md-surface-container text-md-on-surface cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  {themeMode === 'dark' ? (
                    <Sun className="w-4 h-4 text-amber-500 dark:text-amber-300" />
                  ) : (
                    <Moon className="w-4 h-4 text-md-primary" />
                  )}
                  <span>Tema visual</span>
                </span>
                <span className="text-md-primary font-semibold">
                  {themeMode === 'dark' ? 'Dark Studio → Claro' : 'Claro → Dark Studio'}
                </span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={projectExportBusy || (!bundle && characterList.length === 0)}
                  onClick={() => {
                    setMobileNavOpen(false);
                    handleExportProject();
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 text-xs font-medium rounded-xl border border-md-outline-variant bg-md-surface-container text-md-on-surface disabled:opacity-40 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{projectExportBusy ? 'Exportando…' : 'Exportar'}</span>
                </button>
                <button
                  type="button"
                  disabled={projectImportBusy}
                  onClick={() => {
                    setMobileNavOpen(false);
                    projectImportInputRef.current?.click();
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 text-xs font-medium rounded-xl border border-md-outline-variant bg-md-surface-container text-md-on-surface disabled:opacity-40 cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>Importar</span>
                </button>
              </div>
              <PWAInstallButton
                variant="drawer"
                onActionComplete={() => setMobileNavOpen(false)}
              />
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  navigateSection('export');
                }}
                className="w-full min-h-[48px] px-4 text-sm font-medium rounded-xl bg-md-primary hover:brightness-110 text-md-on-primary active:scale-[0.98] transition-all cursor-pointer"
              >
                Exportar Pose JSON
              </button>
            </div>
          </div>
        </div>
      )}

      {!isOnline && (
        <div
          role="status"
          className="px-3 sm:px-5 py-1.5 text-[11px] sm:text-xs border-b bg-amber-500/15 border-amber-600/35 dark:border-amber-500/40 text-amber-950 dark:text-amber-100 flex items-center gap-2 shrink-0"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
          <span className="leading-snug">
            Modo sin conexión: Estudio, Montaje PSD, Lip-Sync local y exportaciones PNG/WebM siguen funcionando. Solo la IA y el MP4 de servidor requieren red.
          </span>
        </div>
      )}

      {projectNotice && (
        <div
          className={`px-3 sm:px-5 py-1.5 text-xs border-b flex items-start sm:items-center justify-between gap-3 shrink-0 ${
            projectNotice.kind === 'ok'
              ? 'bg-emerald-500/15 border-emerald-600/30 dark:border-emerald-500/40 text-emerald-900 dark:text-emerald-200'
              : 'bg-red-500/15 border-red-600/30 dark:border-red-500/40 text-red-900 dark:text-red-200'
          }`}
        >
          <span className="line-clamp-2 sm:line-clamp-none leading-snug">{projectNotice.text}</span>
          <button
            type="button"
            onClick={() => setProjectNotice(null)}
            className="p-0.5 rounded hover:bg-md-surface-highest/60 cursor-pointer shrink-0"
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
              <div className="p-8 text-center text-xs text-md-on-surface-variant">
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
          {sceneGestureSession && (
            <SceneActingOverlayModal
              bundle={bundle}
              profile={profile}
              session={sceneGestureSession}
              expressionLibrary={expressionLibrary}
              clampExpression={clampExpressionForBundle}
              onCommit={handleCommitSceneGestureEdit}
              onRevert={handleRevertSceneGestureEdit}
              onCancel={handleCancelSceneGestureEdit}
              onSaveBodyPose={handleSaveBodyPose}
              onOpenShowcase={() => {
                setSceneGestureSession(null);
                setWorkshopMode('sheet');
                navigateSection('workshop');
              }}
            />
          )}
        </main>
      )}

      {bootingSaved ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div className="text-sm font-medium text-md-on-surface-variant">
            Verificando biblioteca de personajes…
          </div>
        </div>
      ) : section === 'psd' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <Suspense
            fallback={
              <div className="p-8 text-center text-xs text-md-on-surface-variant">
                Cargando Montaje…
              </div>
            }
          >
            <PsdImporterView
            bundle={bundle}
            activeCharacterId={activeCharacterId}
            profile={profile}
            lastImport={lastPsdImport}
            onImportComplete={(res) => {
              latestBundleRef.current = res.bundle;
              setBundle(res.bundle);
              setLastPsdImport(res);
              if (res.mode === 'new_character' || !bundle) {
                const freshProfile = createNeutralPoseProfile(res.characterName);
                latestProfileRef.current = freshProfile;
                setProfile(freshProfile);
                resetHistoryState();
                savedCustomArmsRef.current = null;
                setActiveCharIdState(res.bundle.rigDefinition.id);
              } else {
                savedCustomArmsRef.current = null;
                resetHistoryState();
              }
              setExpr((prev) =>
                applyNeutralPoseForView(
                  prev,
                  res.bundle,
                  res.mode === 'new_character' || !bundle
                    ? getDefaultAngleFromCapabilities(res.bundle.capabilities)
                    : undefined
                )
              );
              setSelectedSlot((prev) => clampSelectedSlotForBundle(prev, res.bundle));
            }}
            onUpdateBundleAndDef={(rebuilt) => {
              latestBundleRef.current = rebuilt;
              setBundle(rebuilt);
              savedCustomArmsRef.current = null;
              resetHistoryState();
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
              if (activeCharacterId && activeCharacterId !== targetId) {
                await flushAllPendingRigSaves();
              }
              cancelPendingBundleSave(targetId);
              await saveCustomCharacter(targetId, name, bundleToSave, finalProfile);
              lastPersistedProfileRef.current = { id: targetId, profile: finalProfile };
              setActiveCharacterId(targetId);
              setActiveCharIdState(targetId);
              setCharacterList(loadCharacterIndex());
              const finalBundle: RigAssetBundle = {
                ...bundleToSave,
                rigDefinition: { ...bundleToSave.rigDefinition, id: targetId, name },
              };
              latestBundleRef.current = finalBundle;
              latestProfileRef.current = finalProfile;
              if (mode === 'new_character' || !activeCharacterId) {
                savedCustomArmsRef.current = null;
                resetHistoryState();
              }
              setBundle(finalBundle);
              setProfile(finalProfile);
            }}
            onReturnToStudio={() => setSection('studio')}
            />
          </Suspense>
        </main>
      ) : !bundle ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div className="max-w-md rounded-2xl border border-md-outline-variant bg-md-surface-container p-6 space-y-4">
            {loadError ? (
              <p className="text-sm font-medium text-red-700 dark:text-red-300">{loadError}</p>
            ) : (
              <>
                <div className="w-11 h-11 rounded-xl bg-md-primary-container border border-md-primary/30 flex items-center justify-center mx-auto text-md-on-primary-container">
                  <FileUp className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-md-on-surface">
                    No hay ningún personaje cargado
                  </h2>
                  <p className="text-xs text-md-on-surface-variant leading-relaxed">
                    El estudio comienza vacío para trabajar con el esquema de capas estandarizado.
                    Importa un archivo .PSD para activar Estudio, Actuación y Ficha y Escenas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSection('psd')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-md-primary hover:brightness-110 text-xs font-medium text-md-on-primary cursor-pointer"
                >
                  <FileUp className="w-4 h-4" />
                  Ir a Montaje y Guía Oficial
                </button>
              </>
            )}
          </div>
        </div>
      ) : section === 'scene' ? null : section === 'export' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <Suspense fallback={<div className="p-8 text-center text-xs text-md-on-surface-variant">Cargando Exportación…</div>}>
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
      ) : (() => {
        const isWorkshopSubStripVisible = section === 'workshop';
        const renderWorkshopModeStrip = () =>
          isWorkshopSubStripVisible ? (
            <div
              className={`${
                workshopMode === 'acting' && mobilePanel !== 'canvas'
                  ? 'hidden lg:flex'
                  : 'flex'
              } shrink-0 px-3 lg:px-5 py-1.5 border-b border-md-outline-variant bg-md-surface-low items-center justify-between gap-2 overflow-x-auto no-scrollbar`}
            >
              <div
                className="flex items-center gap-1 p-0.5 rounded-lg bg-md-surface-container border border-md-outline-variant shrink-0"
                role="tablist"
                aria-label="Modos de Actuación y Ficha"
              >
                {(
                  [
                    ['acting', 'Estudio en Vivo'],
                    ['library', 'Biblioteca y Taller'],
                    ['sheet', 'Ficha Visual'],
                  ] as const
                ).map(([id, label]) => {
                  const active = workshopMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setWorkshopMode(id);
                        if (id === 'acting') {
                          setMobilePanel((cur) => (cur === 'layers' ? 'canvas' : cur));
                        }
                      }}
                      className={`min-h-[34px] lg:min-h-0 px-3 py-1.5 lg:py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-md-secondary-container text-md-on-secondary-container'
                          : 'text-md-on-surface-variant hover:text-md-on-surface'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <span className="hidden md:inline text-[11px] text-md-on-surface-variant truncate">
                {workshopMode === 'acting'
                  ? 'Expresiones, posturas y pruebas rápidas en vivo'
                  : workshopMode === 'library'
                    ? 'Gestos animados, biblioteca de expresiones y poses corporales'
                    : 'Turnaround, bocas, ojos, cejas y notas IA por variante'}
              </span>
            </div>
          ) : null;

        if (section === 'workshop' && workshopMode !== 'acting') {
          return (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {renderWorkshopModeStrip()}
              <main className="flex-1 overflow-y-auto studio-scroll">
                <Suspense
                  fallback={
                    <div className="p-8 text-center text-xs text-md-on-surface-variant">
                      Cargando Actuación y Ficha…
                    </div>
                  }
                >
                  <PerformanceSheetView
                    bundle={bundle}
                    profile={profile}
                    currentExpr={expr}
                    expressionLibrary={expressionLibrary}
                    animatedGestures={animatedGestures}
                    area={workshopMode === 'sheet' ? 'sheet' : 'workshop'}
                    onAreaChange={(a) => setWorkshopMode(a === 'sheet' ? 'sheet' : 'library')}
                    workshopTab={workshopSubTab}
                    onWorkshopTabChange={setWorkshopSubTab}
                    sheetTab={sheetSubTab}
                    onSheetTabChange={setSheetSubTab}
                    hideOuterHeader
                    onChangeAngle={(ang) => updateExpr({ ang })}
                    onSelectPatch={(patch) => {
                      updateExpr(patch);
                      setInspectorTab('expressions');
                      setWorkshopMode('acting');
                    }}
                    onOpenLibraryItemInStudio={(item) => {
                      updateExpr(
                        gestureToExpressionPatch(item, bundle.capabilities, expr.ang, bundle.rigDefinition)
                      );
                      setInspectorTab('expressions');
                      setWorkshopMode('acting');
                    }}
                    onUpsertLibraryItem={handleUpsertLibraryItem}
                    onDuplicateLibraryItem={handleDuplicateLibraryItem}
                    onDeleteLibraryItem={handleDeleteLibraryItem}
                    onResetDefaultLibrary={handleResetDefaultLibrary}
                    onSaveBodyPose={handleSaveBodyPose}
                    onDeleteBodyPose={handleDeleteBodyPose}
                    onUpsertAnimatedGesture={handleUpsertAnimatedGesture}
                    onDeleteAnimatedGesture={handleDeleteAnimatedGesture}
                    onUpdateVariantAiNote={handleUpdateVariantAiNote}
                    onOpenMontaje={() => navigateSection('psd')}
                  />
                </Suspense>
              </main>
            </div>
          );
        }

        const isStudioSection = section === 'studio';
        const isActingSection = !isStudioSection;

        return (
        /* 3-Column Workspace (Estudio vs Actuación en Vivo cleanly separated across Mobile & Desktop) */
        <ReferenceCompareProvider
          compareEnabled={isStudioSection && compareEnabled && availableAngles.length >= 2}
          referenceAng={referenceAng}
        >
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {renderWorkshopModeStrip()}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Left Outliner (Capas in Estudio; hidden in Actuación en Vivo) */}
          {isStudioSection && (
          <aside
            className={`${
              mobilePanel === 'layers'
                ? 'flex flex-1 min-h-0 w-full order-2 rounded-t-2xl border-t border-md-outline-variant'
                : 'hidden'
            } ${
              desktopOutlinerOpen ? 'lg:flex' : 'lg:hidden'
            } lg:order-1 lg:w-[272px] lg:rounded-none lg:border-t-0 lg:border-r lg:border-md-outline-variant shrink-0 bg-md-surface-low flex-col min-h-0`}
          >
            {isStudioSection && (
            <div className="lg:hidden shrink-0 px-3 py-2 border-b border-md-outline-variant flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-md-on-surface truncate">Capas</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="flex items-center rounded-full border border-md-outline-variant/75 bg-md-surface-container overflow-hidden mr-0.5">
                  <button
                    type="button"
                    disabled={historyPast.length === 0}
                    onClick={handleUndo}
                    title="Deshacer"
                    aria-label="Deshacer"
                    className="p-1.5 text-md-on-surface hover:bg-md-surface-high disabled:opacity-30 disabled:pointer-events-none cursor-pointer border-r border-md-outline-variant/60"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={historyFuture.length === 0}
                    onClick={handleRedo}
                    title="Rehacer"
                    aria-label="Rehacer"
                    className="p-1.5 text-md-on-surface hover:bg-md-surface-high disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileSheetExpanded((v) => !v)}
                  title={mobileSheetExpanded ? 'Ver personaje' : 'Expandir panel'}
                  aria-label={mobileSheetExpanded ? 'Ver personaje' : 'Expandir panel'}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer"
                >
                  {mobileSheetExpanded ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Ver personaje</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Expandir</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetExpanded(false);
                    setMobilePanel('inspector');
                  }}
                  title="Ir a Poses Clave"
                  aria-label="Ir a Poses Clave"
                  className="p-1.5 rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetExpanded(false);
                    setMobilePanel('canvas');
                  }}
                  className="px-3 py-1.5 text-[11px] font-medium rounded-full bg-md-primary text-md-on-primary cursor-pointer"
                >
                  Lienzo
                </button>
              </div>
            </div>
            )}
            <>
                <div className="px-3 pt-2.5 pb-2 border-b border-md-outline-variant space-y-2 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-md-on-surface truncate">
                      Capas <span className="text-md-outline">·</span>{' '}
                      <span className="text-md-on-surface-variant font-normal">
                        {HEAD_ANGLE_LABELS[expr.ang]}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setDesktopOutlinerOpen(false)}
                      title="Plegar panel de capas"
                      aria-label="Plegar panel de capas"
                      className="hidden lg:inline-flex p-1.5 rounded-full text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer shrink-0 transition-colors"
                    >
                      <PanelLeftClose className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <div className="flex-1 min-w-0">
                      <M3SegmentedBar<'groups' | 'zstack'>
                        size="sm"
                        value={outlinerMode}
                        onChange={(nextMode) => setOutlinerMode(nextMode)}
                        options={[
                          { id: 'groups', label: 'Anatomía', activeTone: 'secondary' },
                          { id: 'zstack', label: 'Orden Z', activeTone: 'primary' },
                        ]}
                      />
                    </div>
                    <InfoTip
                      title="Anatomía vs Orden Z"
                      text="«Anatomía» agrupa las piezas por cabeza y cuerpo para editarlas rápido. «Orden Z» muestra el apilado exacto de dibujo de arriba a abajo para subir o bajar capas por vista."
                      className="px-1 shrink-0"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <LayerLegendStrip variant="studio" />
                    <div className="flex items-center gap-2 shrink-0">
                      {hiddenSlots.size > 0 && (
                        <button
                          type="button"
                          onClick={handleShowAllLayers}
                          className="text-md-primary hover:underline cursor-pointer whitespace-nowrap font-medium"
                        >
                          Mostrar ({hiddenSlots.size})
                        </button>
                      )}
                      {hasZOverridesForAng && (
                        <button
                          type="button"
                          onClick={handleResetZOverrides}
                          className="text-md-warning hover:underline cursor-pointer whitespace-nowrap font-medium"
                          title="Restaurar orden anatómico automático"
                        >
                          Restaurar Z
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-3">
                  {outlinerMode === 'zstack' ? (
                    <ZStackOutliner
                      entriesTopFirst={globalZStackTopFirst}
                      selectedSlot={selectedSlot}
                      selectedSlots={selectedSlots}
                      showSelection={showOutlinerSelection}
                      hiddenSlots={hiddenSlots}
                      hasCustomOrder={hasZOverridesForAng}
                      showHeaderActions={false}
                      onSelectEntry={(slotId, isAdditive, armPass) => {
                        handleSelectSlot(slotId, {
                          ctrlKey: isAdditive,
                          metaKey: isAdditive,
                        } as React.MouseEvent);
                        if (armPass === 'Behind' || armPass === 'Front') {
                          setArmEditTarget('upper');
                        }
                        
                      }}
                      onToggleHide={handleToggleHideEntry}
                      onShowAll={handleShowAllLayers}
                      onReorder={handleReorderZStack}
                      onResetOrder={handleResetZOverrides}
                    />
                  ) : (
                  <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="px-2 flex items-center justify-between text-[11px] font-medium text-md-on-surface-variant">
                      <span>Grupos anatómicos</span>
                      <span className="text-[11px] text-md-on-surface-variant/80">
                        Z en Orden Z
                      </span>
                    </div>
                    <div
                      className="px-1 pt-0.5 flex flex-wrap items-center gap-1.5"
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
                            className="px-2.5 py-1 text-[11px] font-medium rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer whitespace-nowrap transition-colors"
                          >
                            {lbl}
                          </button>
                        ))}
                      {showOutlinerSelection && selectedSlots.length > 1 ? (
                        <button
                          type="button"
                          onClick={handleClearMultiSelect}
                          className="ml-auto px-2.5 py-1 text-[11px] font-mono rounded-full bg-md-secondary-container text-md-on-secondary-container cursor-pointer transition-colors"
                          title="Volver a selección de una sola capa"
                        >
                          {selectedSlots.length} sel ×
                        </button>
                      ) : (
                        <span className="ml-auto text-[11px] text-md-on-surface-variant/80 whitespace-nowrap">
                          Ctrl+clic: varias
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
                          <div className="w-full px-1 py-0.5 mt-1 flex items-center justify-between text-[11px] font-medium text-md-on-surface-variant rounded-md hover:bg-md-surface-high/60">
                            <div className="flex items-center gap-0.5 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedGroups((prev) => ({ ...prev, head: !prev.head }))
                                }
                                className="p-0.5 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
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
                                className="flex-1 text-left px-1 py-0.5 truncate hover:text-md-primary cursor-pointer"
                                title="Seleccionar todas las piezas de la cabeza (cráneo, cabello, orejas y cara)"
                              >
                                Cabeza
                              </button>
                            </div>
                            <span className="px-1 text-[10px] font-mono tabular-nums text-md-on-surface-variant/80">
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
                        className={`group flex items-center justify-between gap-1 ${faceDepthPad} pr-2 py-1 rounded-md text-xs transition-colors ${
                          isSel
                            ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                            : isMultiSel
                              ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35'
                              : 'text-md-on-surface hover:bg-md-surface-high/70 border border-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            handleSelectSlot(slot, e);
                            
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
                                className="text-[9px] text-amber-700 dark:text-amber-300/85 font-mono truncate max-w-[64px] shrink-0"
                              >
                                ↳{customParentName}
                                {hasViewOverride ? '*' : ''}
                              </span>
                            )}
                            {node?.provenance === 'png_custom' ? (
                              <ImagePlus className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : node?.provenance === 'mirrored' ? (
                              <FlipHorizontal2 className="w-3 h-3 text-cyan-600 dark:text-cyan-400 shrink-0" />
                            ) : node?.provenance === 'shared' ? (
                              <span
                                title={editedInView ? 'Heredada de Shared/ · Editada en Estudio' : 'Heredada de Shared/'}
                                className="inline-flex shrink-0"
                              >
                                <Link2
                                  className={`w-3 h-3 ${
                                    editedInView ? 'text-amber-600 dark:text-amber-400' : 'text-cyan-600 dark:text-cyan-400/90'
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
                                  className="px-1 py-px rounded border border-cyan-600/35 dark:border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-800 dark:text-cyan-300 shrink-0"
                                >
                                  C/S/L
                                </span>
                              ) : null;
                            })()}
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            {subZOffset !== 0 && (
                              <span className="text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
                                Z{subZOffset > 0 ? `+${subZOffset}` : subZOffset}
                              </span>
                            )}
                            {changed && (
                              <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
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
                            className={`p-0.5 rounded hover:bg-md-surface-highest cursor-pointer ${
                              isSlotHiddenInPreview(hiddenSlots, slot)
                                ? 'text-cyan-700 dark:text-cyan-300 opacity-100'
                                : 'text-md-on-surface-variant hover:text-md-on-surface'
                            }`}
                          >
                            {isSlotHiddenInPreview(hiddenSlots, slot) ? (
                              <EyeOff className="w-3 h-3" />
                            ) : (
                              <Eye className="w-3 h-3" />
                            )}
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
                            <div className="w-full px-1 py-0.5 flex items-center justify-between text-[10px] font-medium text-md-on-surface-variant rounded-md hover:bg-md-surface-high/60">
                              <div className="flex items-center gap-0.5 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedGroups((prev) => ({ ...prev, face: !prev.face }))
                                  }
                                  className="p-0.5 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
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
                                    
                                  }}
                                  className="flex-1 text-left px-1 py-0.5 truncate hover:text-md-primary cursor-pointer"
                                  title="Seleccionar ojos, cejas, nariz y boca/cara"
                                >
                                  {expr.ang === 'profile' ? 'Cara (Perfil 1 lado)' : 'Cara'}
                                </button>
                              </div>
                              <span className="px-1 text-[10px] font-mono tabular-nums text-md-on-surface-variant/80">
                                {visibleCoreFaceSubs.length}
                              </span>
                            </div>
                            {!faceCollapsed && visibleCoreFaceSubs.map(renderHeadSubSlotButton)}
                          </div>
                        )}
                        {visibleSkinFeatures.length > 0 && (
                          <div className="space-y-0.5">
                            <div className="w-full px-1 py-0.5 flex items-center justify-between text-[10px] font-medium text-md-on-surface-variant rounded-md hover:bg-md-surface-high/60">
                              <div className="flex items-center gap-0.5 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedGroups((prev) => ({
                                      ...prev,
                                      features: !prev.features,
                                    }))
                                  }
                                  className="p-0.5 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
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
                                    
                                  }}
                                  className="flex-1 text-left px-1 py-0.5 truncate hover:text-md-primary cursor-pointer"
                                  title="Seleccionar lunar y vello facial"
                                >
                                  Rasgos
                                </button>
                              </div>
                              <span className="px-1 text-[10px] font-mono tabular-nums text-md-on-surface-variant/80">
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
                              ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                              : isHairPairMulti
                                ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35'
                                : 'text-md-on-surface hover:bg-md-surface-high/70 border border-transparent'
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
                              className="p-0.5 -ml-1 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer shrink-0"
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
                                
                              }}
                              className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span className="truncate">Cabello</span>
                                {fNode?.provenance === 'shared' && (
                                  <Link2
                                    className={`w-3 h-3 shrink-0 ${
                                      fEdited ? 'text-amber-600 dark:text-amber-400' : 'text-cyan-600 dark:text-cyan-400/90'
                                    }`}
                                  />
                                )}
                                <span className="px-1 py-px rounded border border-purple-600/30 dark:border-purple-500/35 bg-purple-500/10 text-[9px] leading-none text-purple-800 dark:text-purple-200 shrink-0">
                                  {hairPair.middleSlots.length > 0
                                    ? 'Frente + Medio + Trasero'
                                    : 'Frente + Trasero'}
                                </span>
                                {fTriplet?.hasTriplet && (
                                  <span
                                    title={formatTripletTooltip(fTriplet)}
                                    className="px-1 py-px rounded border border-cyan-600/30 dark:border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-800 dark:text-cyan-300 shrink-0"
                                  >
                                    C/S/L
                                  </span>
                                )}
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                {fZOffset !== 0 && (
                                  <span className="text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
                                    Z{fZOffset > 0 ? `+${fZOffset}` : fZOffset}
                                  </span>
                                )}
                                {fChanged && (
                                  <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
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
                                    ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/45'
                                    : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/60 border border-transparent'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    handleSelectSlot(subSlot, e);
                                    
                                  }}
                                  className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                                >
                                  <span className="flex items-center gap-1 min-w-0">
                                    <span className="truncate">↳ {subLabel}</span>
                                    {subTriplet?.hasTriplet && (
                                      <span
                                        title={formatTripletTooltip(subTriplet)}
                                        className="px-1 py-px rounded border border-cyan-600/30 dark:border-cyan-500/35 bg-cyan-500/10 text-[8px] font-mono leading-none text-cyan-800 dark:text-cyan-300 shrink-0"
                                      >
                                        C/S/L
                                      </span>
                                    )}
                                  </span>
                                  <span className="flex items-center gap-1 font-mono tabular-nums text-[9px] shrink-0">
                                    {subZ !== 0 && (
                                      <span className="text-amber-700 dark:text-amber-400">
                                        Z{subZ > 0 ? `+${subZ}` : subZ}
                                      </span>
                                    )}
                                    {(Math.abs(subEv.dx) > 0.2 ||
                                      Math.abs(subEv.scaleX - 1) > 0.004) && (
                                      <span className="text-md-on-surface-variant">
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
                            ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                            : isMultiSel
                              ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35'
                              : 'text-md-on-surface hover:bg-md-surface-high/70 border border-transparent'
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
                              className="p-0.5 -ml-1 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer shrink-0"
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
                              
                            }}
                            className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span className={`truncate ${!node ? 'text-md-on-surface-variant/60' : ''}`}>
                                {getSlotMeta(slot, bundle.capabilities.customSlots, expr.ang).label.split(' (')[0]}
                              </span>
                              {customParentName && (
                                <span
                                  title={
                                    hasViewOverride
                                      ? `Padre en ${HEAD_ANGLE_LABELS[expr.ang]}: ${customParentName}`
                                      : `Padre personalizado: ${customParentName}`
                                  }
                                  className="text-[9px] text-amber-700 dark:text-amber-300/85 font-mono truncate max-w-[60px] shrink-0"
                                >
                                  ↳{customParentName}
                                  {hasViewOverride ? '*' : ''}
                                </span>
                              )}
                              {node?.provenance === 'png_custom' ? (
                                <ImagePlus className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              ) : node?.provenance === 'mirrored' ? (
                                <FlipHorizontal2 className="w-3 h-3 text-cyan-600 dark:text-cyan-400 shrink-0" />
                              ) : node?.provenance === 'shared' ? (
                                <span
                                  title={editedInView ? 'Heredada de Shared/ · Editada en Estudio' : 'Heredada de Shared/'}
                                  className="inline-flex shrink-0"
                                >
                                  <Link2
                                    className={`w-3 h-3 ${
                                      editedInView ? 'text-amber-600 dark:text-amber-400' : 'text-cyan-600 dark:text-cyan-400/90'
                                    }`}
                                  />
                                </span>
                              ) : null}
                              {nestedShadows.length > 0 && (
                                <span className="px-1 py-px rounded border border-indigo-600/30 dark:border-indigo-500/35 bg-indigo-500/10 text-[9px] leading-none text-indigo-800 dark:text-indigo-300 shrink-0">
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
                                    className="px-1 py-px rounded border border-cyan-600/30 dark:border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-800 dark:text-cyan-300 shrink-0"
                                  >
                                    C/S/L
                                  </span>
                                ) : null;
                              })()}
                            </span>
                            <span className="flex items-center gap-1 shrink-0">
                              {zOffset !== 0 && (
                                <span className="text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
                                  Z{zOffset > 0 ? `+${zOffset}` : zOffset}
                                </span>
                              )}
                              {changed && (
                                <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
                                  {ev.dx !== 0 ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}` : ''}
                                  {Math.abs(ev.scaleX - 1) > 0.004
                                    ? ` · ${Math.round(ev.scaleX * 100)}%`
                                    : ''}
                                </span>
                              )}
                            </span>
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
                                
                              }}
                              className={`w-full flex items-center justify-between gap-1.5 pl-7 pr-2 py-1 rounded text-[11px] transition-colors cursor-pointer ${
                                shSel
                                  ? 'bg-indigo-500/20 text-indigo-900 dark:text-indigo-200 border border-indigo-600/40 dark:border-indigo-500/45'
                                  : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/60 border border-transparent'
                              }`}
                            >
                              <span className="truncate">↳ {sh.label}</span>
                              <span className="text-[9px] font-mono text-indigo-700 dark:text-indigo-300/80 shrink-0">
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

              <div className="space-y-1 pt-2 border-t border-md-outline-variant">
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
                      <div className="w-full px-1 py-0.5 flex items-center justify-between text-[11px] font-medium text-md-on-surface-variant rounded-md hover:bg-md-surface-high/60">
                        <div className="flex items-center gap-0.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedGroups((prev) => ({ ...prev, body: !prev.body }))
                            }
                            className="p-0.5 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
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
                              
                            }}
                            className="flex-1 text-left px-1 py-0.5 truncate hover:text-md-primary cursor-pointer"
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
                              
                            }}
                            title="Seleccionar y editar ambos brazos a la vez (simetría automática en frontal/trasera)"
                            className={`px-1.5 py-0.5 rounded-md text-[9px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                              showOutlinerSelection &&
                              selectedSlots.includes('armRight') &&
                              selectedSlots.includes('armLeft')
                                ? 'bg-cyan-500/20 border-cyan-600/45 dark:border-cyan-500/50 text-cyan-800 dark:text-cyan-200'
                                : 'bg-md-surface-container border-md-outline-variant text-md-on-surface-variant hover:text-md-primary hover:border-md-primary/40'
                            }`}
                          >
                            Brazos
                          </button>
                        )}
                        <span className="px-1 text-[10px] font-mono tabular-nums text-md-on-surface-variant/80">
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
                                  ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                                  : showOutlinerSelection && selectedSlots.includes('neck')
                                    ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35'
                                    : 'text-md-on-surface hover:bg-md-surface-high/70 border border-transparent'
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
                                    className="p-0.5 -ml-1 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer shrink-0"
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
                                    
                                  }}
                                  className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left cursor-pointer"
                                >
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <span className={`truncate ${!neckNode ? 'text-md-on-surface-variant/60' : ''}`}>
                                      Cuello
                                    </span>
                                    <span
                                      title="Pertenece a los ejes de Cabeza (Yaw / Pitch). Para bajar cuello + cabeza en inclinación corporal, usa «Ajuste cervical» en Torso o Cuerpo."
                                      className="px-1 py-px rounded border border-md-outline-variant bg-md-surface-container text-[9px] leading-none text-md-on-surface-variant shrink-0"
                                    >
                                      Cabeza
                                    </span>
                                    {neckNode?.provenance === 'shared' && (
                                      <Link2
                                        className={`w-3 h-3 shrink-0 ${
                                          neckEditedInView ? 'text-amber-600 dark:text-amber-400' : 'text-cyan-600 dark:text-cyan-400/90'
                                        }`}
                                      />
                                    )}
                                    {hasNeckShadow && (
                                      <span className="px-1 py-px rounded border border-indigo-600/30 dark:border-indigo-500/35 bg-indigo-500/10 text-[9px] leading-none text-indigo-800 dark:text-indigo-300 shrink-0">
                                        Sombra
                                      </span>
                                    )}
                                    {neckTripletInfo?.hasTriplet && (
                                      <span
                                        title={formatTripletTooltip(neckTripletInfo)}
                                        className="px-1 py-px rounded border border-cyan-600/30 dark:border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-800 dark:text-cyan-300 shrink-0"
                                      >
                                        C/S/L
                                      </span>
                                    )}
                                  </span>
                                  <span className="flex items-center gap-1 shrink-0">
                                    {zOffsetNeck !== 0 && (
                                      <span className="text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
                                        Z{zOffsetNeck > 0 ? `+${zOffsetNeck}` : zOffsetNeck}
                                      </span>
                                    )}
                                    {neckChanged && neckEv && (
                                      <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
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
                            </div>
                          ) : null}

                          {hasNeckShadow && (isNeckShadowOpen || !hasNeckBase) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                handleSelectSlot('neckShadow', e);
                                
                              }}
                              className={`w-full flex items-center justify-between gap-1.5 ${
                                hasNeckBase ? 'pl-7' : 'pl-2'
                              } pr-2 py-1 rounded text-[11px] transition-colors cursor-pointer ${
                                showOutlinerSelection && selectedSlot === 'neckShadow'
                                  ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                                  : showOutlinerSelection && selectedSlots.includes('neckShadow')
                                    ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35'
                                    : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/70 border border-transparent'
                              }`}
                            >
                              <span className="truncate">
                                {hasNeckBase ? '↳ Sombra del Cuello' : 'Sombra del Cuello'}
                              </span>
                              <span className="text-[9px] font-mono text-indigo-700 dark:text-indigo-300/80 shrink-0">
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
                                  ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                                  : isCollarMultiSel
                                    ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35'
                                    : 'text-md-on-surface hover:bg-md-surface-high/70 border border-transparent'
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
                                    className="p-0.5 -ml-1 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer shrink-0"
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
                                    
                                  }}
                                  className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                                >
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <span className={`truncate ${!collarNode ? 'text-md-on-surface-variant/60' : ''}`}>
                                      Cuello de Camisa
                                    </span>
                                    {collarNode?.provenance === 'shared' && (
                                      <Link2
                                        className={`w-3 h-3 shrink-0 ${
                                          collarEditedInView ? 'text-amber-600 dark:text-amber-400' : 'text-cyan-600 dark:text-cyan-400/90'
                                        }`}
                                      />
                                    )}
                                    {collarSlots.length > 1 && (
                                      <span className="px-1 py-px rounded border border-purple-600/30 dark:border-purple-500/35 bg-purple-500/10 text-[9px] leading-none text-purple-800 dark:text-purple-200 shrink-0">
                                        Frente + Trasero
                                      </span>
                                    )}
                                    {collarTripletInfo?.hasTriplet && (
                                      <span
                                        title={formatTripletTooltip(collarTripletInfo)}
                                        className="px-1 py-px rounded border border-cyan-600/30 dark:border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-800 dark:text-cyan-300 shrink-0"
                                      >
                                        C/S/L
                                      </span>
                                    )}
                                  </span>
                                  <span className="flex items-center gap-1 shrink-0">
                                    {collarZ !== 0 && (
                                      <span className="text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
                                        Z{collarZ > 0 ? `+${collarZ}` : collarZ}
                                      </span>
                                    )}
                                    {collarChanged && collarEv && (
                                      <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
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
                                        ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/45'
                                        : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/60 border border-transparent'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        handleSelectSlot(cSlot, e);
                                        
                                      }}
                                      className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                                    >
                                      <span className="flex items-center gap-1 min-w-0">
                                        <span className="truncate">↳ {subLabel}</span>
                                        {subTriplet?.hasTriplet && (
                                          <span
                                            title={formatTripletTooltip(subTriplet)}
                                            className="px-1 py-px rounded border border-cyan-600/30 dark:border-cyan-500/35 bg-cyan-500/10 text-[8px] font-mono leading-none text-cyan-800 dark:text-cyan-300 shrink-0"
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
                                          <span className="text-md-on-surface-variant">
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
                            ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                            : isMultiSel
                              ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35'
                              : 'text-md-on-surface hover:bg-md-surface-high/70 border border-transparent'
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
                            className="p-0.5 -ml-1 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer shrink-0"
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
                              <span className="text-[9px] font-mono text-md-on-surface-variant/80 shrink-0">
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
                                className="text-[9px] text-amber-700 dark:text-amber-300/85 font-mono truncate max-w-[64px] shrink-0"
                              >
                                ↳{customParentName}
                                {hasViewOverride ? '*' : ''}
                              </span>
                            )}
                            {node?.provenance === 'png_custom' ? (
                              <ImagePlus className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : node?.provenance === 'shared' ? (
                              <span
                                title={editedInView ? 'Heredada de Shared/ · Editada en Estudio' : 'Heredada de Shared/'}
                                className="inline-flex shrink-0"
                              >
                                <Link2
                                  className={`w-3 h-3 ${
                                    editedInView ? 'text-amber-600 dark:text-amber-400' : 'text-cyan-600 dark:text-cyan-400/90'
                                  }`}
                                />
                              </span>
                            ) : null}
                            {nestedShadows.length > 0 && (
                              <span className="px-1 py-px rounded border border-indigo-600/30 dark:border-indigo-500/35 bg-indigo-500/10 text-[9px] leading-none text-indigo-800 dark:text-indigo-300 shrink-0">
                                Sombra
                              </span>
                            )}
                            {tripletInfo?.hasTriplet && (
                              <span
                                title={formatTripletTooltip(tripletInfo)}
                                className="px-1 py-px rounded border border-cyan-600/30 dark:border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-800 dark:text-cyan-300 shrink-0"
                              >
                                C/S/L
                              </span>
                            )}
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            {bodyZOffset !== 0 && (
                              <span className="text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
                                Z{bodyZOffset > 0 ? `+${bodyZOffset}` : bodyZOffset}
                              </span>
                            )}
                            {changed && (
                              <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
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
                            className={`p-0.5 rounded hover:bg-md-surface-highest cursor-pointer ${
                              isSlotHiddenInPreview(hiddenSlots, slot)
                                ? 'text-cyan-700 dark:text-cyan-300 opacity-100'
                                : 'text-md-on-surface-variant hover:text-md-on-surface'
                            }`}
                          >
                            {isSlotHiddenInPreview(hiddenSlots, slot) ? (
                              <EyeOff className="w-3 h-3" />
                            ) : (
                              <Eye className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Hierarchical Arm Tree: Upper-Arm angles -> Forearm poses + inline Anteb. ↑ / Sup. ↑ toggle */}
                      {isArmExpanded && armAngleGroups.length > 0 && (
                        <div className="pl-3 space-y-1 pt-0.5 pb-1 border-l border-md-outline-variant ml-2.5">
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
                                  className={`flex items-center justify-between gap-1 px-1 py-1 rounded-md text-[10px] font-medium transition-colors ${
                                    isUpperGroupSelected
                                      ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                                      : 'text-md-on-surface hover:bg-md-surface-high/70 border border-transparent'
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
                                    className="p-0.5 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer shrink-0"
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
                                      
                                    }}
                                    title="Seleccionar solo este ángulo de Brazo Superior (sin abrir antebrazo)"
                                    className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                                  >
                                    <span className="truncate">{grp.label}</span>
                                    <span className="text-[9px] font-mono text-md-on-surface-variant/80 shrink-0">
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
                                          className={`flex items-center justify-between gap-1 pl-1.5 pr-1 py-1 rounded-md text-[10px] transition-colors ${
                                            isActivePose
                                              ? 'bg-cyan-500/20 text-cyan-900 dark:text-cyan-200 border border-cyan-600/40 dark:border-cyan-500/40'
                                              : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/60 border border-transparent'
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
                                                  ? 'bg-md-primary-container border-md-primary/45 text-md-on-primary-container hover:brightness-95 dark:hover:brightness-110'
                                                  : 'bg-amber-500/20 border-amber-600/40 dark:border-amber-500/45 text-amber-800 dark:text-amber-200 hover:bg-amber-500/30'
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
                                              className="p-0.5 rounded text-md-on-surface-variant hover:text-red-600 dark:hover:text-red-300 cursor-pointer shrink-0"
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
                                        className="w-full flex items-center gap-1 px-1.5 py-1 rounded-md text-[10px] text-md-primary hover:bg-md-primary-container/40 border border-dashed border-md-outline-variant cursor-pointer"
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
                                
                              }}
                              className={`w-full flex items-center justify-between gap-1.5 pl-7 pr-2 py-1 rounded text-[11px] transition-colors cursor-pointer ${
                                shSel
                                  ? 'bg-indigo-500/20 text-indigo-900 dark:text-indigo-200 border border-indigo-600/40 dark:border-indigo-500/45'
                                  : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/60 border border-transparent'
                              }`}
                            >
                              <span className="truncate">↳ {sh.label}</span>
                              <span className="text-[9px] font-mono text-indigo-700 dark:text-indigo-300/80 shrink-0">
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
                  <div className="space-y-1 pt-2 border-t border-md-outline-variant">
                    <div className="w-full px-1 py-0.5 flex items-center justify-between text-[11px] font-medium text-md-on-surface-variant rounded-md hover:bg-md-surface-high/60">
                      <div className="flex items-center gap-0.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedGroups((prev) => ({ ...prev, secondary: !prev.secondary }))
                          }
                          className="p-0.5 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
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
                            
                          }}
                          className="flex-1 text-left px-1 py-0.5 truncate hover:text-md-primary cursor-pointer"
                          title="Seleccionar todas las piezas de secundarios y reacciones"
                        >
                          Secundarios y Reacciones
                        </button>
                      </div>
                      <span className="px-1 text-[10px] font-mono tabular-nums text-md-on-surface-variant/80">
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
                                ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                                : isMultiSel
                                  ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35'
                                  : 'text-md-on-surface hover:bg-md-surface-high/70 border border-transparent'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                handleSelectSlot(slot, e);
                                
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
                                    className="text-[9px] text-amber-700 dark:text-amber-300/85 font-mono truncate max-w-[60px] shrink-0"
                                  >
                                    ↳{customParentName}
                                    {hasViewOverride ? '*' : ''}
                                  </span>
                                )}
                                {node?.provenance === 'png_custom' ? (
                                  <ImagePlus className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                ) : node?.provenance === 'shared' ? (
                                  <span
                                    title={editedInView ? 'Heredada de Shared/ · Editada en Estudio' : 'Heredada de Shared/'}
                                    className="inline-flex shrink-0"
                                  >
                                    <Link2
                                      className={`w-3 h-3 ${
                                        editedInView ? 'text-amber-600 dark:text-amber-400' : 'text-cyan-600 dark:text-cyan-400/90'
                                      }`}
                                    />
                                  </span>
                                ) : null}
                                {tripletInfo?.hasTriplet && (
                                  <span
                                    title={formatTripletTooltip(tripletInfo)}
                                    className="px-1 py-px rounded border border-cyan-600/30 dark:border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-800 dark:text-cyan-300 shrink-0"
                                  >
                                    C/S/L
                                  </span>
                                )}
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                {secZOffset !== 0 && (
                                  <span className="text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
                                    Z{secZOffset > 0 ? `+${secZOffset}` : secZOffset}
                                  </span>
                                )}
                                {changed && (
                                  <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
                                    {ev.dx !== 0 ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}` : ''}
                                    {Math.abs(ev.scaleX - 1) > 0.004
                                      ? ` · ${Math.round(ev.scaleX * 100)}%`
                                      : ''}
                                  </span>
                                )}
                              </span>
                            </button>
                          </div>
                        );
                      })}
                  </div>
                );
              })()}

              {bundle.capabilities.customSlots.some(
                (cs) => cs.views === 'all' || cs.views.includes(expr.ang)
              ) && (
                <div className="space-y-1 pt-2 border-t border-md-outline-variant">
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
                        <div className="w-full px-1 py-0.5 flex items-center justify-between text-[11px] font-medium text-amber-700 dark:text-amber-300/90 rounded-md hover:bg-md-surface-high/60">
                          <div className="flex items-center gap-0.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedGroups((prev) => ({ ...prev, custom: !prev.custom }))
                              }
                              className="p-0.5 rounded hover:bg-md-surface-highest text-amber-700/80 dark:text-amber-400/70 hover:text-amber-800 dark:hover:text-amber-200 cursor-pointer"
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
                                
                              }}
                              className="flex-1 text-left px-1 py-0.5 truncate hover:text-amber-200 cursor-pointer"
                              title="Seleccionar todos los slots personalizados visibles"
                            >
                              Slots Personalizados
                            </button>
                          </div>
                          <span className="px-1 text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-400/70">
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
                                  ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                                  : isPairMulti
                                    ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35'
                                    : 'text-md-on-surface hover:bg-md-surface-high/70 border border-transparent'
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
                                  className="p-0.5 -ml-1 rounded hover:bg-md-surface-highest text-md-on-surface-variant hover:text-md-on-surface cursor-pointer shrink-0"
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
                                      className="text-[9px] text-amber-700 dark:text-amber-300/85 font-mono truncate max-w-[56px] shrink-0"
                                    >
                                      ↳{customParentName}
                                      {hasViewOverride ? '*' : ''}
                                    </span>
                                    <span className="px-1 py-px rounded border border-purple-600/30 dark:border-purple-500/35 bg-purple-500/10 text-[9px] leading-none text-purple-800 dark:text-purple-200 shrink-0">
                                      {pairedCustom.middleSlots.length > 0
                                        ? 'Frente + Medio + Trasero'
                                        : 'Frente + Trasero'}
                                    </span>
                                  </span>
                                  <span className="flex items-center gap-1 shrink-0">
                                    {customZOffset !== 0 && (
                                      <span className="text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
                                        Z{customZOffset > 0 ? `+${customZOffset}` : customZOffset}
                                      </span>
                                    )}
                                    {changed && (
                                      <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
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
                                        ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/45'
                                        : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/60 border border-transparent'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        handleSelectSlot(def.id, e);
                                        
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
                                            className="px-1 py-px rounded border border-cyan-600/30 dark:border-cyan-500/35 bg-cyan-500/10 text-[8px] font-mono leading-none text-cyan-800 dark:text-cyan-300 shrink-0"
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
                                          <span className="text-md-on-surface-variant">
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
                              ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                              : isMultiSel
                                ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35'
                                : 'text-md-on-surface hover:bg-md-surface-high/70 border border-transparent'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              handleSelectSlot(cs.id, e);
                              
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
                                className="text-[9px] text-amber-700 dark:text-amber-300/85 font-mono truncate max-w-[60px] shrink-0"
                              >
                                ↳{customParentName}
                                {hasViewOverride ? '*' : ''}
                              </span>
                              {node?.provenance === 'png_custom' ? (
                                <ImagePlus className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              ) : node?.provenance === 'shared' ? (
                                <span
                                  title={editedInView ? 'Heredada de Shared/ · Editada en Estudio' : 'Heredada de Shared/'}
                                  className="inline-flex shrink-0"
                                >
                                  <Link2
                                    className={`w-3 h-3 ${
                                      editedInView ? 'text-amber-600 dark:text-amber-400' : 'text-cyan-600 dark:text-cyan-400/90'
                                    }`}
                                  />
                                </span>
                              ) : editedInView ? (
                                <Link2 className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                              ) : null}
                              {(() => {
                                const tripletInfo = node
                                  ? getNodeTripletInfo(bundle.nodes, mapping.activeNodeKey)
                                  : null;
                                return tripletInfo?.hasTriplet ? (
                                  <span
                                    title={formatTripletTooltip(tripletInfo)}
                                    className="px-1 py-px rounded border border-cyan-600/30 dark:border-cyan-500/35 bg-cyan-500/10 text-[9px] font-mono leading-none text-cyan-800 dark:text-cyan-300 shrink-0"
                                  >
                                    C/S/L
                                  </span>
                                ) : null;
                              })()}
                            </span>
                            <span className="flex items-center gap-1 shrink-0">
                              {customZOffset !== 0 && (
                                <span className="text-[10px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
                                  Z{customZOffset > 0 ? `+${customZOffset}` : customZOffset}
                                </span>
                              )}
                              {changed && (
                                <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
                                  {ev.dx !== 0 ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}` : ''}
                                  {Math.abs(ev.scaleX - 1) > 0.004
                                    ? ` · ${Math.round(ev.scaleX * 100)}%`
                                    : ''}
                                </span>
                              )}
                            </span>
                          </button>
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
          </aside>
          )}

          {/* Center Viewport Stage */}
          <main
            className={`${
              mobilePanel === 'canvas'
                ? 'flex flex-1'
                : mobileSheetExpanded
                  ? 'hidden'
                  : 'flex h-[42dvh] min-h-[210px] shrink-0'
            } lg:flex lg:flex-1 lg:h-auto lg:min-h-0 order-1 lg:order-2 flex-col min-w-0 min-h-0 bg-md-surface-lowest`}
          >
            {/* Unified Workspace Stage Toolbar */}
            <div className="flex px-2 lg:px-4 py-1.5 lg:py-2 border-b border-md-outline-variant bg-md-surface-low items-center justify-between gap-2 lg:gap-3 flex-nowrap shrink-0">
              <div className="relative flex-1 min-w-0 flex items-center">
              <div className="flex items-center gap-2 min-w-0 overflow-x-auto no-scrollbar pr-5 lg:pr-0">
                {/* Desktop Outliner Toggle (Estudio only) */}
                {isStudioSection && (
                <button
                  type="button"
                  onClick={() => setDesktopOutlinerOpen((v) => !v)}
                  title={desktopOutlinerOpen ? 'Plegar capas' : 'Mostrar capas'}
                  aria-label={desktopOutlinerOpen ? 'Plegar capas' : 'Mostrar capas'}
                  className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    desktopOutlinerOpen
                      ? 'border-md-primary/45 bg-md-secondary-container text-md-on-secondary-container'
                      : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                  }`}
                >
                  {desktopOutlinerOpen ? (
                    <PanelLeftClose className="w-3.5 h-3.5" />
                  ) : (
                    <PanelLeftOpen className="w-3.5 h-3.5" />
                  )}
                  Capas
                </button>
                )}

                {/* View Selector (moved next to framing; preserves live turn angles) */}
                <div
                  className="flex items-center gap-0.5 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg shrink-0"
                  role="group"
                  aria-label="Vista del personaje"
                >
                  {availableAngles.map((angOption) => (
                    <button
                      key={angOption}
                      type="button"
                      onClick={() => handleSwitchViewAngle(angOption)}
                      className={`px-2 py-1 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        expr.ang === angOption
                          ? 'bg-md-primary text-md-on-primary font-medium'
                          : 'text-md-on-surface-variant hover:text-md-on-surface'
                      }`}
                    >
                      {HEAD_ANGLE_LABELS[angOption]}
                    </button>
                  ))}
                </div>

                {/* Camera Framing */}
                <div
                  className="flex items-center gap-0.5 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg shrink-0"
                  role="group"
                  aria-label="Encuadre de cámara"
                >
                  {(Object.keys(cameraViews) as CameraViewId[]).map((vId) => (
                    <button
                      key={vId}
                      type="button"
                      onClick={() => {
                        updateExpr({ view: vId });
                        setZoom(1);
                        setPan({ x: 0, y: 0 });
                      }}
                      className={`px-2 py-1 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        expr.view === vId
                          ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                          : 'text-md-on-surface-variant hover:text-md-on-surface'
                      }`}
                    >
                      {cameraViews[vId].label}
                    </button>
                  ))}
                </div>
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none lg:hidden absolute right-0 top-0 bottom-0 w-6 bg-gradient-to-l from-md-surface-low to-transparent"
              />
              </div>

              {/* Right Toolbar Cluster: Compare & Aids (Estudio) or Blink (Actuación) · Undo/Redo (Estudio) · Zoom */}
              <div className="flex items-center gap-1.5 shrink-0">
                {isStudioSection && availableAngles.length >= 2 && (
                  <button
                    type="button"
                    onClick={handleToggleCompareView}
                    title="Ver otra vista sincronizada al mismo giro"
                    aria-pressed={compareEnabled}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      compareEnabled
                        ? 'border-md-primary/50 bg-md-secondary-container text-md-on-secondary-container'
                        : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Comparar</span>
                  </button>
                )}

                {isActingSection ? (
                  <button
                    type="button"
                    disabled={expr.ang === 'back34' || expr.ang === 'back0'}
                    onClick={() => setAutoBlink((v) => !v)}
                    title="Parpadeo automático de prueba"
                    aria-pressed={autoBlink && expr.ang !== 'back34' && expr.ang !== 'back0'}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 disabled:pointer-events-none ${
                      autoBlink && expr.ang !== 'back34' && expr.ang !== 'back0'
                        ? 'border-md-primary/50 bg-md-secondary-container text-md-on-secondary-container'
                        : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Parpadeo</span>
                  </button>
                ) : (
                /* Ayudas Popover (Estudio only) */
                <div ref={stageAidsRef} className="relative shrink-0">
                  {(() => {
                    const activeBlink =
                      autoBlink && expr.ang !== 'back34' && expr.ang !== 'back0';
                    const activeCount =
                      (onionSkinZero ? 1 : 0) +
                      (showGizmo ? 1 : 0) +
                      (showRefGuides ? 1 : 0) +
                      (hideHair ? 1 : 0) +
                      (activeBlink ? 1 : 0);
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => setStageAidsOpen((v) => !v)}
                          aria-expanded={stageAidsOpen}
                          aria-haspopup="menu"
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            stageAidsOpen
                              ? 'border-md-primary/45 bg-md-secondary-container text-md-on-secondary-container'
                              : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                          }`}
                        >
                          <span>Ayudas</span>
                          {activeCount > 0 && (
                            <span className="font-mono tabular-nums text-[10px] text-md-on-surface-variant">
                              · {activeCount}
                            </span>
                          )}
                          <ChevronDown className="w-3 h-3 text-md-on-surface-variant" />
                        </button>
                        {stageAidsOpen && (
                          <div
                            role="menu"
                            className="absolute right-0 mt-1.5 w-48 p-1.5 rounded-xl border border-md-outline-variant bg-md-surface-high shadow-xl z-40 space-y-1"
                          >
                            <button
                              type="button"
                              role="menuitemcheckbox"
                              aria-checked={onionSkinZero}
                              onClick={() => setOnionSkinZero((v) => !v)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-lg transition-colors cursor-pointer ${
                                onionSkinZero
                                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                                  : 'text-md-on-surface hover:bg-md-surface-highest'
                              }`}
                            >
                              <span className="inline-flex items-center gap-2">
                                <Layers className="w-3.5 h-3.5" />
                                Cebolla 0
                              </span>
                              <span className="text-[10px] font-mono">
                                {onionSkinZero ? 'ON' : 'OFF'}
                              </span>
                            </button>
                            <button
                              type="button"
                              role="menuitemcheckbox"
                              aria-checked={showGizmo}
                              onClick={() => setShowGizmo((v) => !v)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-lg transition-colors cursor-pointer ${
                                showGizmo
                                  ? 'bg-md-secondary-container text-md-on-secondary-container'
                                  : 'text-md-on-surface hover:bg-md-surface-highest'
                              }`}
                            >
                              <span className="inline-flex items-center gap-2">
                                <Crosshair className="w-3.5 h-3.5" />
                                Pivote
                              </span>
                              <span className="text-[10px] font-mono">
                                {showGizmo ? 'ON' : 'OFF'}
                              </span>
                            </button>
                            <button
                              type="button"
                              role="menuitemcheckbox"
                              aria-checked={hideHair}
                              onClick={() => setHideHair((v) => !v)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-lg transition-colors cursor-pointer ${
                                hideHair
                                  ? 'bg-md-secondary-container text-md-on-secondary-container'
                                  : 'text-md-on-surface hover:bg-md-surface-highest'
                              }`}
                            >
                              <span className="inline-flex items-center gap-2">
                                {hideHair ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                                Sin pelo
                              </span>
                              <span className="text-[10px] font-mono">
                                {hideHair ? 'ON' : 'OFF'}
                              </span>
                            </button>
                            <button
                              type="button"
                              role="menuitemcheckbox"
                              aria-checked={activeBlink}
                              disabled={expr.ang === 'back34' || expr.ang === 'back0'}
                              onClick={() => setAutoBlink((v) => !v)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                                activeBlink
                                  ? 'bg-md-secondary-container text-md-on-secondary-container'
                                  : 'text-md-on-surface hover:bg-md-surface-highest'
                              }`}
                            >
                              <span>Parpadeo</span>
                              <span className="text-[10px] font-mono">
                                {activeBlink ? 'ON' : 'OFF'}
                              </span>
                            </button>
                            <div className="my-1 border-t border-md-outline-variant/70" />
                            <button
                              type="button"
                              role="menuitemcheckbox"
                              aria-checked={showRefGuides}
                              onClick={handleToggleRefGuides}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-lg transition-colors cursor-pointer ${
                                showRefGuides
                                  ? 'bg-md-secondary-container text-md-on-secondary-container'
                                  : 'text-md-on-surface hover:bg-md-surface-highest'
                              }`}
                            >
                              <span className="inline-flex items-center gap-2">
                                <Ruler className="w-3.5 h-3.5" />
                                Guías de altura
                              </span>
                              <span className="text-[10px] font-mono">
                                {showRefGuides ? 'ON' : 'OFF'}
                              </span>
                            </button>
                            {showRefGuides && (
                              <div className="flex items-center gap-1 px-1 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => setGuidesEditable((v) => !v)}
                                  className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] rounded-md border transition-colors cursor-pointer ${
                                    guidesEditable
                                      ? 'border-amber-500/60 bg-amber-500/18 text-amber-900 dark:text-amber-200 font-medium'
                                      : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface'
                                  }`}
                                >
                                  {guidesEditable ? (
                                    <>
                                      <Unlock className="w-3 h-3" />
                                      Mover ON
                                    </>
                                  ) : (
                                    <>
                                      <Lock className="w-3 h-3" />
                                      Mover guías
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={handleResetGuideLines}
                                  title="Restablecer líneas guía"
                                  aria-label="Restablecer líneas guía"
                                  className="p-1 rounded-md border border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
                )}

                {isStudioSection && (
                <div className="hidden lg:flex items-center gap-0.5 pl-1 ml-0.5 border-l border-md-outline-variant">
                  <button
                    type="button"
                    disabled={historyPast.length === 0}
                    onClick={handleUndo}
                    title="Deshacer (Ctrl+Z)"
                    aria-label="Deshacer"
                    className="p-1.5 rounded-md text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={historyFuture.length === 0}
                    onClick={handleRedo}
                    title="Rehacer (Ctrl+Shift+Z)"
                    aria-label="Rehacer"
                    className="p-1.5 rounded-md text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                )}

                {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }}
                    title="Centrar y restablecer zoom (100%)"
                    aria-label="Restablecer cámara al 100%"
                    className="md:hidden inline-flex items-center gap-1 px-2 py-1 text-[10px] font-mono tabular-nums rounded-lg border border-md-outline-variant bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{Math.round(zoom * 100)}%</span>
                  </button>
                )}

                <div className="hidden md:flex items-center gap-0.5 pl-1 ml-0.5 border-l border-md-outline-variant">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                    aria-label="Alejar"
                    className="p-1 text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono tabular-nums text-md-on-surface w-9 text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(4, Number((z + 0.15).toFixed(2))))}
                    aria-label="Acercar"
                    className="p-1 text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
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
                      aria-label="Restablecer cámara"
                      className="p-1 text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Canvas Stage (side-by-side reference on lg+ · PiP on tablet/mobile · floating probe dock on mobile) */}
            <div className="relative flex-1 min-h-0 flex overflow-hidden">
              {/* Primary Editable Canvas */}
              <div className="relative flex-1 min-w-0 min-h-0 stage-checker overflow-hidden">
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
                  className={`w-full h-full block touch-none ${
                    isActingSection ? 'cursor-default' : 'cursor-crosshair'
                  } ${isStudioSection && pickingElbowPivot ? 'ring-2 ring-inset ring-cyan-400/70' : ''}`}
                />

                <StudioGuideOverlay
                  visible={isStudioSection && showRefGuides}
                  guides={resolvedWorldGuides}
                  bundle={bundle}
                  view={expr.view}
                  zoom={zoom}
                  pan={pan}
                  editable={guidesEditable}
                  labelSide="left"
                  onChangeGuideWorldY={handleChangeGuideWorldY}
                />

                {/* Quiet contextual readout: hide noisy slot telemetry in Grupos or Actuación */}
                {isStudioSection && inspectorMode === 'piece' ? (
                  <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-2 text-[11px] text-md-on-surface-variant bg-md-surface-container/90 backdrop-blur-sm px-2.5 py-1 rounded-lg border border-md-outline-variant shadow-sm">
                    <span className="font-medium text-md-on-surface">{activeSlotInfo.label}</span>
                    <span aria-hidden="true" className="text-md-outline">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-md-on-surface-variant">
                      Pivote: {activeSlotInfo.pivot9}
                    </span>
                    <span aria-hidden="true" className="text-md-outline">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-md-primary">
                      ΔX{' '}
                      {activeSlotInfo.dx >= 0
                        ? `+${activeSlotInfo.dx.toFixed(1)}`
                        : activeSlotInfo.dx.toFixed(1)}
                      px
                    </span>
                    <span aria-hidden="true" className="text-md-outline">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-md-primary">
                      W {(activeSlotInfo.scaleX * 100).toFixed(1)}%
                    </span>
                    <span aria-hidden="true" className="text-md-outline">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-md-on-surface-variant">
                      {activeSlotInfo.rotation.toFixed(1)}°
                    </span>
                  </div>
                ) : isStudioSection && compareEnabled ? (
                  <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-md-outline-variant/95 bg-md-surface-low/92 backdrop-blur-md shadow-sm text-[11px] text-md-on-surface-variant">
                    <span>Editando</span>
                    <span aria-hidden="true" className="text-md-outline">·</span>
                    <span className="font-medium text-md-on-surface">
                      {HEAD_ANGLE_LABELS[expr.ang]}
                    </span>
                  </div>
                ) : null}

                {/* Subtle desktop canvas hint */}
                <div className="hidden lg:block pointer-events-none absolute bottom-2.5 right-3 text-[11px] text-md-on-surface-variant/80">
                  {isActingSection
                    ? 'Rueda zoom · Shift+Arrastrar encuadre'
                    : pickingElbowPivot
                      ? 'Clic sobre la articulación del codo · Shift+Arrastrar vista'
                      : 'Clic selecciona · Arrastra ΔX/ΔY · Rueda zoom · Shift+Arrastrar'}
                </div>

                {/* Tablet/Mobile PiP synchronized reference (Estudio only) */}
                {isStudioSection && compareEnabled && availableAngles.length >= 2 && (
                  <div className="lg:hidden">
                    <StudioReferenceViewport
                      bundle={bundle}
                      profile={profile}
                      expr={effectiveExpr}
                      availableAngles={availableAngles}
                      referenceAng={referenceAng}
                      onChangeReferenceAng={setReferenceAng}
                      onSwapWithActive={handleSwapReferenceView}
                      onClose={() => setCompareEnabled(false)}
                      zoom={zoom}
                      pan={pan}
                      hideHair={hideHair}
                      hiddenSlots={hiddenSlots}
                      clampForAngle={clampExprForReferenceAngle}
                      variant="pip"
                      pipExpanded={pipExpanded}
                      onTogglePipExpand={() => setPipExpanded((v) => !v)}
                      showGuides={showRefGuides}
                      guidesEditable={guidesEditable}
                      guideLines={resolvedWorldGuides}
                      onToggleGuides={handleToggleRefGuides}
                      onChangeGuideWorldY={handleChangeGuideWorldY}
                    />
                  </div>
                )}

                {/* Mobile floating mini turn-probe dock over the canvas (Estudio only) */}
                {isStudioSection && mobilePanel === 'canvas' &&
                  (() => {
                    const activeAxisKey: PoseAxis =
                      inspectorMode === 'groups'
                        ? previewScope === 'body'
                          ? studioAxis === 'pitch'
                            ? 'bodyPitch'
                            : 'body'
                          : studioAxis === 'pitch'
                            ? 'pitch'
                            : 'yaw'
                        : editAxis;
                    const activeAxisLabel =
                      inspectorMode === 'groups'
                        ? `${studioAxis === 'pitch' ? 'Pitch' : 'Yaw'} · ${
                            previewScope === 'both'
                              ? 'Ambos'
                              : previewScope === 'head'
                                ? 'Cabeza'
                                : 'Cuerpo'
                          }`
                        : editAxis === 'yaw'
                          ? 'Yaw cabeza'
                          : editAxis === 'pitch'
                            ? 'Pitch cabeza'
                            : editAxis === 'body'
                              ? 'Giro cuerpo'
                              : 'Inclinación';
                    const activeAxisValue =
                      inspectorMode === 'groups'
                        ? getCurrentUnifiedMagnitude(studioAxis, previewScope)
                        : getCurrentAxisMagnitude(editAxis);
                    return (
                      <StudioMobileProbeDock
                        expr={expr}
                        expanded={mobileProbeExpanded}
                        onToggleExpand={() => setMobileProbeExpanded((v) => !v)}
                        sceneGestureActive={false}
                        inspectorMode={inspectorMode}
                        studioAxis={studioAxis}
                        editAxis={editAxis}
                        previewScope={previewScope}
                        turntablePlaying={turntablePlaying}
                        turntableMode={turntableMode}
                        turntableActiveAxes={turntableActiveAxes}
                        onTurntableModeChange={setTurntableMode}
                        onToggleTurntable={handleToggleTurntable}
                        onZeroAll={() => {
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
                        onSnapExtreme={(ax, ext) => {
                          snapToKeyExtreme(ax, ext);
                        }}
                        onUpdateExpr={updateExpr}
                        onStopTurntable={() => setTurntablePlaying(false)}
                        activeAxisValue={activeAxisValue}
                        activeAxisLabel={activeAxisLabel}
                        activeAxisKey={activeAxisKey}
                        onSetActiveAxisValue={(v) => {
                          if (inspectorMode === 'groups') {
                            updateExpr(
                              buildUnifiedAxisPreviewPatch(
                                studioAxis,
                                v,
                                previewScope,
                                false
                              )
                            );
                          } else {
                            updateExpr(buildAxisPreviewPatch(activeAxisKey, v, false));
                          }
                        }}
                        onSnapActiveExtreme={(ext) => {
                          if (inspectorMode === 'groups') {
                            handleStudioExtremeChange(ext);
                          } else {
                            snapToKeyExtreme(activeAxisKey, ext);
                          }
                        }}
                      />
                    );
                  })()}
              </div>

              {/* Desktop Side-by-Side Synchronized Reference Viewport (Estudio only) */}
              {isStudioSection && compareEnabled && availableAngles.length >= 2 && (
                <div className="hidden lg:flex flex-1 min-w-0 min-h-0">
                  <StudioReferenceViewport
                    bundle={bundle}
                    profile={profile}
                    expr={effectiveExpr}
                    availableAngles={availableAngles}
                    referenceAng={referenceAng}
                    onChangeReferenceAng={setReferenceAng}
                    onSwapWithActive={handleSwapReferenceView}
                    onClose={() => setCompareEnabled(false)}
                    zoom={zoom}
                    pan={pan}
                    hideHair={hideHair}
                    hiddenSlots={hiddenSlots}
                    clampForAngle={clampExprForReferenceAngle}
                    variant="side"
                    showGuides={showRefGuides}
                    guidesEditable={guidesEditable}
                    guideLines={resolvedWorldGuides}
                    onToggleGuides={handleToggleRefGuides}
                    onChangeGuideWorldY={handleChangeGuideWorldY}
                  />
                </div>
              )}
            </div>

            {/* Slim Bottom Key-Pose Scrubbing Bar (Estudio only) */}
            {isStudioSection && (() => {
              const activeAxisKey: PoseAxis =
                inspectorMode === 'groups'
                  ? previewScope === 'body'
                    ? studioAxis === 'pitch'
                      ? 'bodyPitch'
                      : 'body'
                    : studioAxis === 'pitch'
                      ? 'pitch'
                      : 'yaw'
                  : editAxis;
              const activeAxisLabel =
                inspectorMode === 'groups'
                  ? `${studioAxis === 'pitch' ? 'Pitch' : 'Yaw'} · ${
                      previewScope === 'both'
                        ? 'Ambos'
                        : previewScope === 'head'
                          ? 'Cabeza'
                          : 'Cuerpo'
                    }`
                  : editAxis === 'yaw'
                    ? 'Yaw cabeza'
                    : editAxis === 'pitch'
                      ? 'Pitch cabeza'
                      : editAxis === 'body'
                        ? 'Giro cuerpo'
                        : 'Inclinación';
              const activeAxisValue =
                inspectorMode === 'groups'
                  ? getCurrentUnifiedMagnitude(studioAxis, previewScope)
                  : getCurrentAxisMagnitude(editAxis);
              const fmtAxis = (v: number) => (v >= 0 ? `+${v.toFixed(2)}` : v.toFixed(2));
              const bpRaw = expr.bodyPitch ?? 0;
              const bpEff = resolveEffectiveBodyPitch(expr);
              const headRollVal = expr.headRoll ?? 0;
              const bodyRollVal = expr.bodyRoll ?? 0;
              const headDeg = Math.round(headRollVal * (expr.ang === 'profile' ? 20 : 22));
              const bodyDeg = Math.round(bodyRollVal * (expr.ang === 'profile' ? 11 : 14));

              return (
                <div className="hidden lg:block px-4 py-2.5 border-t border-md-outline-variant bg-md-surface-low space-y-2.5 shrink-0">
                  {/* Compact Single-Row Primary Bar */}
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2 shrink-0 text-xs">
                      <span className="font-medium text-md-on-surface whitespace-nowrap">
                        {activeAxisLabel}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-md-primary w-11 text-right">
                        {fmtAxis(activeAxisValue)}
                      </span>
                    </div>

                    <div className="flex-1 min-w-[120px]">
                      <M3SliderTrack
                        value={activeAxisValue}
                        min={-1}
                        max={1}
                        step={0.02}
                        neutralValue={0}
                        defaultValue={0}
                        ariaLabel={`Deslizador de ${activeAxisLabel}`}
                        onChange={(v) => {
                          setTurntablePlaying(false);
                          if (inspectorMode === 'groups') {
                            updateExpr(
                              buildUnifiedAxisPreviewPatch(studioAxis, v, previewScope, false)
                            );
                          } else {
                            updateExpr(buildAxisPreviewPatch(activeAxisKey, v, false));
                          }
                        }}
                      />
                    </div>

                    <div className="flex items-center gap-1 font-mono tabular-nums text-[11px] shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          inspectorMode === 'groups'
                            ? handleStudioExtremeChange('minus1')
                            : snapToKeyExtreme(activeAxisKey, 'minus1')
                        }
                        className="px-2.5 py-1 rounded-full bg-md-surface-container hover:bg-md-secondary-container text-md-on-surface hover:text-md-on-secondary-container transition-colors cursor-pointer"
                      >
                        −1
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (inspectorMode === 'groups') {
                            handleStudioExtremeChange('zero');
                          } else {
                            snapToKeyExtreme(activeAxisKey, 'zero');
                          }
                        }}
                        className="px-2.5 py-1 rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface transition-colors cursor-pointer"
                      >
                        0
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          inspectorMode === 'groups'
                            ? handleStudioExtremeChange('plus1')
                            : snapToKeyExtreme(activeAxisKey, 'plus1')
                        }
                        className="px-2.5 py-1 rounded-full bg-md-surface-container hover:bg-md-primary text-md-on-surface hover:text-md-on-primary transition-colors cursor-pointer"
                      >
                        +1
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 pl-2.5 border-l border-md-outline-variant shrink-0">
                      <button
                          type="button"
                          onClick={handleToggleTurntable}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full md-elevation-1 transition-all cursor-pointer whitespace-nowrap ${
                            turntablePlaying
                              ? 'bg-md-tertiary text-md-on-tertiary'
                              : 'bg-md-primary hover:brightness-110 text-md-on-primary'
                          }`}
                        >
                          {turntablePlaying ? (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              Pausar
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" />
                              Probar giro
                            </>
                          )}
                        </button>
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
                        className="px-3 py-1.5 text-[11px] font-medium rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer whitespace-nowrap transition-colors"
                      >
                        Todo a 0
                      </button>
                      <button
                        type="button"
                        onClick={() => setProbeAdvancedOpen((v) => !v)}
                        aria-expanded={probeAdvancedOpen}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                          probeAdvancedOpen
                            ? 'bg-md-secondary-container text-md-on-secondary-container'
                            : 'bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                        }`}
                      >
                        Avanzada
                        <ChevronDown
                          className={`w-3 h-3 transition-transform duration-150 ${
                            probeAdvancedOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Expandable Advanced Drawer (all 4 axes + turntable mode + lateral roll) */}
                  {probeAdvancedOpen && (
                    <div className="pt-3 border-t border-md-outline-variant/60 space-y-3">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1 text-md-on-surface-variant">
                            <span>
                              Todos los ejes <span aria-hidden="true">·</span>{' '}
                              {HEAD_ANGLE_LABELS[expr.ang]}
                            </span>
                            <InfoTip
                              title="Modos de prueba continua"
                              text="Elige qué anima el botón Probar giro: solo el eje actual, todo el rig, Órbita 3D o pruebas combinadas en diagonales."
                            />
                          </span>
                          <select
                            value={turntableMode}
                            onChange={(e) =>
                              setTurntableMode(e.target.value as TurntableProbeMode)
                            }
                            title="Alcance contextual de la animación continua de giro"
                            className="px-3 py-1.5 text-[11px] rounded-full border border-md-outline-variant/70 bg-md-surface-lowest text-md-on-surface cursor-pointer"
                          >
                            <option value="active_axis">
                              {inspectorMode === 'groups'
                                ? `Contexto actual (${studioAxis === 'yaw' ? 'Yaw' : 'Pitch'} · ${
                                    previewScope === 'both'
                                      ? 'Ambos'
                                      : previewScope === 'head'
                                        ? 'Cabeza'
                                        : 'Cuerpo'
                                  })`
                                : `Eje de pieza (${
                                    editAxis === 'yaw'
                                      ? 'Yaw Cabeza'
                                      : editAxis === 'pitch'
                                        ? 'Pitch Cabeza'
                                        : editAxis === 'body'
                                          ? 'Giro Cuerpo'
                                          : 'Pitch Cuerpo'
                                  })`}
                            </option>
                            <option value="full_rig">
                              Todo el rig (
                              {previewScope === 'head'
                                ? 'Solo Cabeza'
                                : previewScope === 'body'
                                  ? 'Solo Cuerpo'
                                  : 'Yaw + Pitch'}
                              )
                            </option>
                            <option value="orbit_3d">Órbita 3D</option>
                            <option value="bow_combo">Inclinación + Giro</option>
                            <option value="roll_nod_combo">Ladeo + Asentir</option>
                            <option value="body_pitch_stress">Estrés doble eje</option>
                            <option value="full_3axis_stress">Estrés 3 ejes</option>
                          </select>
                        </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
                        {(
                          [
                            {
                              axis: 'yaw' as const,
                              label: 'Yaw Horizontal',
                              val: expr.yaw,
                              set: (v: number) => updateExpr({ yaw: v }),
                            },
                            {
                              axis: 'pitch' as const,
                              label: 'Pitch Vertical',
                              val: expr.pitch,
                              set: (v: number) => updateExpr({ pitch: v }),
                            },
                            {
                              axis: 'body' as const,
                              label: 'Giro Corporal',
                              val: expr.bodyTurn,
                              set: (v: number) => updateExpr({ bodyTurn: v }),
                            },
                            {
                              axis: 'bodyPitch' as const,
                              label: 'Inclinación Cuerpo',
                              val: bpRaw,
                              set: (v: number) => updateExpr({ bodyPitch: v }),
                            },
                          ]
                        ).map((item) => {
                          const isBp = item.axis === 'bodyPitch';
                          const isActive = turntableActiveAxes.includes(item.axis);
                          return (
                            <div
                              key={item.axis}
                              className={`space-y-1.5 rounded-2xl px-3 py-2 transition-colors ${
                                isActive
                                  ? isBp
                                    ? 'bg-md-tertiary-container/60 ring-1 ring-md-tertiary/40'
                                    : 'bg-md-secondary-container/70 ring-1 ring-md-primary/35'
                                  : 'bg-md-surface-container/60'
                              }`}
                            >
                              <div className="flex items-center justify-between text-xs gap-1">
                                <span
                                  className={`truncate ${
                                    isActive
                                      ? isBp
                                        ? 'text-md-on-tertiary-container font-medium'
                                        : 'text-md-primary font-medium'
                                      : 'text-md-on-surface font-medium'
                                  }`}
                                >
                                  {item.label}
                                </span>
                                <div className="flex items-center gap-1 font-mono tabular-nums text-[11px] shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => snapToKeyExtreme(item.axis, 'minus1')}
                                    className="px-2 py-0.5 rounded-full bg-md-surface-high hover:bg-md-secondary-container text-md-on-surface hover:text-md-on-secondary-container cursor-pointer transition-colors"
                                  >
                                    −1
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => snapToKeyExtreme(item.axis, 'zero')}
                                    className="px-2 py-0.5 rounded-full bg-md-surface-high hover:bg-md-surface-highest text-md-on-surface cursor-pointer transition-colors"
                                  >
                                    0
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => snapToKeyExtreme(item.axis, 'plus1')}
                                    className="px-2 py-0.5 rounded-full bg-md-surface-high hover:bg-md-primary text-md-on-surface hover:text-md-on-primary cursor-pointer transition-colors"
                                  >
                                    +1
                                  </button>
                                  <span
                                    className={`w-11 text-right ${
                                      isBp ? 'text-md-tertiary' : 'text-md-primary'
                                    }`}
                                  >
                                    {fmtAxis(isBp ? bpEff : item.val)}
                                  </span>
                                </div>
                              </div>
                              <M3SliderTrack
                                value={item.val}
                                min={-1}
                                max={1}
                                step={0.02}
                                neutralValue={0}
                                defaultValue={0}
                                ariaLabel={item.label}
                                onChange={(val) => {
                                  setTurntablePlaying(false);
                                  item.set(val);
                                }}
                              />
                              {isBp && (
                                <div className="pt-0.5">
                                  <M3Switch
                                    id="probe-body-pitch-follow-head"
                                    checked={Boolean(expr.bodyPitchFollowHead)}
                                    onChange={(next) => updateExpr({ bodyPitchFollowHead: next })}
                                    label="Seguir cabeza"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-md-outline-variant/60">
                        <span className="text-[11px] font-medium text-md-primary shrink-0">
                          Ladeo lateral
                        </span>
                        <div className="flex-1 min-w-[160px] flex items-center gap-2">
                          <span className="text-[11px] text-md-on-surface-variant shrink-0">Cabeza</span>
                          <div className="flex-1">
                            <M3SliderTrack
                              value={headRollVal}
                              min={-1}
                              max={1}
                              step={0.02}
                              neutralValue={0}
                              defaultValue={0}
                              ariaLabel="Ladeo lateral de cabeza"
                              onChange={(val) => {
                                setTurntablePlaying(false);
                                updateExpr({ headRoll: val });
                              }}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setTurntablePlaying(false);
                              updateExpr({ headRoll: 0 });
                            }}
                            className="px-2 py-0.5 text-[11px] font-mono rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer transition-colors"
                          >
                            0
                          </button>
                          <span className="w-9 text-right font-mono tabular-nums text-[11px] text-md-primary">
                            {headDeg > 0 ? `+${headDeg}°` : `${headDeg}°`}
                          </span>
                        </div>
                        <div className="flex-1 min-w-[160px] flex items-center gap-2">
                          <span className="text-[11px] text-md-on-surface-variant shrink-0">Torso</span>
                          <div className="flex-1">
                            <M3SliderTrack
                              value={bodyRollVal}
                              min={-1}
                              max={1}
                              step={0.02}
                              neutralValue={0}
                              defaultValue={0}
                              ariaLabel="Ladeo lateral de torso"
                              onChange={(val) => {
                                setTurntablePlaying(false);
                                updateExpr({ bodyRoll: val });
                              }}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setTurntablePlaying(false);
                              updateExpr({ bodyRoll: 0 });
                            }}
                            className="px-2 py-0.5 text-[11px] font-mono rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer transition-colors"
                          >
                            0
                          </button>
                          <span className="w-9 text-right font-mono tabular-nums text-[11px] text-md-primary">
                            {bodyDeg > 0 ? `+${bodyDeg}°` : `${bodyDeg}°`}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </main>

          {/* Right Inspector (Estudio = PoseInspector | Actuación = Expresiones/Posturas/IA or Ficha) */}
          <aside
            className={`${
              mobilePanel === 'inspector'
                ? 'flex flex-1 min-h-0 w-full order-3 rounded-t-2xl border-t border-md-outline-variant'
                : 'hidden'
            } lg:flex lg:order-3 lg:w-[356px] lg:rounded-none lg:border-t-0 lg:border-l lg:border-md-outline-variant shrink-0 bg-md-surface-low flex-col min-h-0`}
          >
            {isStudioSection ? (
              <>
                {/* Mobile Estudio Inspector Header */}
                <div className="lg:hidden shrink-0 px-3 py-2 border-b border-md-outline-variant flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-md-on-surface truncate">
                    Poses Clave
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="flex items-center rounded-full border border-md-outline-variant/75 bg-md-surface-container overflow-hidden mr-0.5">
                      <button
                        type="button"
                        disabled={historyPast.length === 0}
                        onClick={handleUndo}
                        title="Deshacer"
                        aria-label="Deshacer"
                        className="p-1.5 text-md-on-surface hover:bg-md-surface-high disabled:opacity-30 disabled:pointer-events-none cursor-pointer border-r border-md-outline-variant/60"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={historyFuture.length === 0}
                        onClick={handleRedo}
                        title="Rehacer"
                        aria-label="Rehacer"
                        className="p-1.5 text-md-on-surface hover:bg-md-surface-high disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                      >
                        <Redo2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileSheetExpanded((v) => !v)}
                      title={mobileSheetExpanded ? 'Ver personaje' : 'Expandir panel'}
                      aria-label={mobileSheetExpanded ? 'Ver personaje' : 'Expandir panel'}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer"
                    >
                      {mobileSheetExpanded ? (
                        <>
                          <Minimize2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Ver personaje</span>
                        </>
                      ) : (
                        <>
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Expandir</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileSheetExpanded(false);
                        setMobilePanel('layers');
                      }}
                      title="Ir a Capas"
                      aria-label="Ir a Capas"
                      className="p-1.5 rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileSheetExpanded(false);
                        setMobilePanel('canvas');
                      }}
                      className="px-3 py-1.5 text-[11px] font-medium rounded-full bg-md-primary text-md-on-primary cursor-pointer"
                    >
                      Lienzo
                    </button>
                  </div>
                </div>

                {/* Compact inline turn probe kept reachable while editing keyposes on mobile */}
                {!mobileSheetExpanded && (
                  <div className="lg:hidden px-3 py-1.5 border-b border-md-outline-variant bg-md-surface-lowest/70 flex items-center gap-2 text-[11px]">
                    <span className="font-mono text-md-on-surface-variant shrink-0">
                      {studioAxis === 'pitch' ? 'Pitch' : 'Yaw'}
                    </span>
                    <div className="flex-1">
                      <M3SliderTrack
                        value={
                          inspectorMode === 'groups'
                            ? getCurrentUnifiedMagnitude(studioAxis, previewScope)
                            : getCurrentAxisMagnitude(editAxis)
                        }
                        min={-1}
                        max={1}
                        step={0.05}
                        neutralValue={0}
                        defaultValue={0}
                        ariaLabel="Prueba rápida de giro"
                        onChange={(v) => {
                          setTurntablePlaying(false);
                          if (inspectorMode === 'groups') {
                            updateExpr(buildUnifiedAxisPreviewPatch(studioAxis, v, previewScope, false));
                          } else {
                            updateExpr(buildAxisPreviewPatch(editAxis, v, false));
                          }
                        }}
                      />
                    </div>
                    <div className="flex items-center gap-1 shrink-0 font-mono tabular-nums">
                      {(['minus1', 'zero', 'plus1'] as const).map((ext) => (
                        <button
                          key={ext}
                          type="button"
                          onClick={() =>
                            inspectorMode === 'groups'
                              ? handleStudioExtremeChange(ext)
                              : snapToKeyExtreme(editAxis, ext)
                          }
                          className="min-w-[28px] min-h-[26px] rounded-full bg-md-surface-high text-md-on-surface cursor-pointer"
                        >
                          {ext === 'minus1' ? '−1' : ext === 'zero' ? '0' : '+1'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Desktop Estudio Inspector Header */}
                <div className="hidden lg:flex items-center justify-between gap-2 px-4 py-2.5 border-b border-md-outline-variant shrink-0">
                  <span className="text-xs font-semibold text-md-on-surface">Poses Clave</span>
                  <span className="text-[11px] text-md-on-surface-variant">
                    Movimiento, ±1 y pivotes
                  </span>
                </div>
              </>
            ) : (
              <>
                {/* Mobile Actuación Single-Row Header: [Expresiones | Posturas | IA] · Expandir · Lienzo */}
                <div className="lg:hidden shrink-0 px-2.5 py-2 border-b border-md-outline-variant flex items-center justify-between gap-1.5">
                  <div className="flex-1 min-w-0">
                    <M3SegmentedBar<'expressions' | 'bodyPhysics' | 'ai'>
                      size="sm"
                      value={inspectorTab}
                      onChange={(tab) => setInspectorTab(tab)}
                      options={[
                        { id: 'expressions', label: 'Expresiones', activeTone: 'secondary' },
                        { id: 'bodyPhysics', label: 'Posturas', activeTone: 'secondary' },
                        { id: 'ai', label: 'IA', activeTone: 'primary' },
                      ]}
                    />
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setMobileSheetExpanded((v) => !v)}
                      title={mobileSheetExpanded ? 'Ver personaje' : 'Expandir panel'}
                      aria-label={mobileSheetExpanded ? 'Ver personaje' : 'Expandir panel'}
                      className="p-2 rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer"
                    >
                      {mobileSheetExpanded ? (
                        <Minimize2 className="w-3.5 h-3.5" />
                      ) : (
                        <Maximize2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileSheetExpanded(false);
                        setMobilePanel('canvas');
                      }}
                      className="px-3 py-1.5 text-[11px] font-medium rounded-full bg-md-primary text-md-on-primary cursor-pointer whitespace-nowrap"
                    >
                      Lienzo
                    </button>
                  </div>
                </div>

                {/* Desktop Actuación Clean Segmented Tabs */}
                <div className="hidden lg:block p-2.5 border-b border-md-outline-variant shrink-0">
                  <M3SegmentedBar<'expressions' | 'bodyPhysics' | 'ai'>
                    size="sm"
                    value={inspectorTab}
                    onChange={(tab) => setInspectorTab(tab)}
                    options={[
                      { id: 'expressions', label: 'Expresiones', activeTone: 'secondary' },
                      { id: 'bodyPhysics', label: 'Posturas', activeTone: 'secondary' },
                      { id: 'ai', label: 'IA', activeTone: 'primary' },
                    ]}
                  />
                </div>
              </>
            )}

            <div className="flex-1 overflow-y-auto studio-scroll p-3 lg:p-4">
              {isStudioSection ? (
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
                  onUpdateFacialRigRules={handleUpdateFacialRigRules}
                  onUpdateShadowRigRules={handleUpdateShadowRigRules}
                  onUpdateBridgePoses={handleUpdateBridgePoses}
                  onUpdateTurnCalibrationProfile={handleUpdateTurnCalibrationProfile}
                  onChangeExpr={updateExpr}
                  armEditTarget={armEditTarget}
                  onArmEditTargetChange={setArmEditTarget}
                  pickingElbowPivot={pickingElbowPivot}
                  pickingElbowSide={
                    pickingElbowPivot && (selectedSlot === 'armLeft' || selectedSlot === 'armRight')
                      ? selectedSlot === 'armLeft'
                        ? 'Left'
                        : 'Right'
                      : null
                  }
                  onTogglePickingElbowPivot={() => {
                    if (pickingElbowPivot) {
                      setPickingElbowPivot(false);
                      elbowDragRef.current = false;
                      if (prePickArmEditTargetRef.current) {
                        setArmEditTarget(prePickArmEditTargetRef.current);
                        prePickArmEditTargetRef.current = null;
                      }
                    } else {
                      prePickArmEditTargetRef.current = armEditTarget;
                      setPickingElbowPivot(true);
                    }
                  }}
                  onStartPickingElbowPivot={handleStartPickingElbowPivot}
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
                  onJumpToPhysicsTab={() => {
                    setInspectorTab('bodyPhysics');
                    setMobileSheetExpanded(false);
                    setWorkshopMode('acting');
                    setSection('workshop');
                  }}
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
                  liveExtreme={turntablePlaying ? liveTurntableState.extreme : undefined}
                  liveAxis={turntablePlaying ? liveTurntableState.targetAxis : undefined}
                  onUpdateBodyPitchForearmOverlap={handleUpdateBodyPitchForearmOverlap}
                  studioLockRestingArms={studioLockRestingArms}
                  onToggleStudioLockRestingArms={handleToggleStudioLockRestingArms}
                />
              ) : inspectorTab === 'ai' ? (
                <StudioAiAssistant
                  bundle={bundle}
                  expr={expr}
                  onPreviewExpression={(patch) => setExpr((prev) => ({ ...prev, ...patch }))}
                  onSaveToLibrary={handleUpsertLibraryItem}
                />
              ) : (
                <ExpressionControls
                  bundle={bundle}
                  expr={expr}
                  mode={inspectorTab === 'bodyPhysics' ? 'bodyPhysics' : 'expressions'}
                  expressionLibrary={expressionLibrary}
                  onChange={updateExpr}
                  onApplyPreset={(patch) => setExpr((prev) => ({ ...prev, ...patch }))}
                  onSaveToLibrary={handleUpsertLibraryItem}
                  onSaveBodyPose={handleSaveBodyPose}
                  onOpenShowcase={() => {
                    setWorkshopMode('sheet');
                    navigateSection('workshop');
                  }}
                  onRandomize={handleRandomizeExpr}
                  onResetExpression={() =>
                    setExpr((prev) => {
                      const targetAng = DEFAULT_EXPRESSION.ang;
                      const nextBase: ExpressionState = {
                        ...DEFAULT_EXPRESSION,
                        armR: resolveArmPoseId(bundle.capabilities, 'Right', DEFAULT_EXPRESSION.armR, targetAng),
                        armL: resolveArmPoseId(bundle.capabilities, 'Left', DEFAULT_EXPRESSION.armL, targetAng),
                      };
                      return clampExpressionForBundle(nextBase, bundle);
                    })
                  }
                />
              )}
            </div>
          </aside>

          {/* Fixed Bottom M3 Navigation Bar (Mobile < lg) — visible on Lienzo */}
          <nav
            aria-label={isStudioSection ? 'Navegación de Estudio' : 'Navegación de Actuación'}
            className={`${
              mobilePanel === 'canvas' ? 'block' : 'hidden'
            } lg:hidden order-4 shrink-0 bg-md-surface-container/95 backdrop-blur-md border-t border-md-outline-variant pb-safe z-30`}
          >
            {isStudioSection ? (
              <div className="grid grid-cols-3 h-15">
                {(
                  [
                    { id: 'canvas' as const, label: 'Lienzo', Icon: Maximize2 },
                    { id: 'layers' as const, label: 'Capas', Icon: Layers },
                    { id: 'inspector' as const, label: 'Poses', Icon: SlidersHorizontal },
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
                      className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                        active ? 'text-md-on-surface font-semibold' : 'text-md-on-surface-variant'
                      }`}
                    >
                      <span
                        className={`px-3.5 py-0.5 rounded-full transition-colors ${
                          active
                            ? 'bg-md-secondary-container text-md-on-secondary-container'
                            : ''
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-4 h-15">
                {(
                  [
                    { id: 'canvas' as const, label: 'Lienzo', Icon: Maximize2 },
                    { id: 'expressions' as const, label: 'Expresiones', Icon: Smile },
                    { id: 'bodyPhysics' as const, label: 'Posturas', Icon: User },
                    { id: 'ai' as const, label: 'IA', Icon: Sparkles },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active =
                    id === 'canvas'
                      ? mobilePanel === 'canvas'
                      : mobilePanel === 'inspector' && inspectorTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setMobileSheetExpanded(false);
                        if (id === 'canvas') {
                          setMobilePanel('canvas');
                        } else {
                          setInspectorTab(id);
                          setMobilePanel('inspector');
                        }
                      }}
                      className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                        active ? 'text-md-on-surface font-semibold' : 'text-md-on-surface-variant'
                      }`}
                    >
                      <span
                        className={`px-3 py-0.5 rounded-full transition-colors ${
                          active
                            ? 'bg-md-secondary-container text-md-on-secondary-container'
                            : ''
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="truncate max-w-full px-1">{label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </nav>
        </div>
        </div>
        <StudioShortcutsModal
          isOpen={showStudioShortcuts}
          onClose={() => setShowStudioShortcuts(false)}
        />
        </ReferenceCompareProvider>
        );
      })()}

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

      <CharacterImportModal
        isOpen={Boolean(pendingCharacterImport)}
        fileName={pendingCharacterImport?.fileName || ''}
        parsed={pendingCharacterImport?.parsed || null}
        parseError={pendingCharacterImport?.parseError || null}
        hasActiveCharacter={Boolean(bundle && activeCharacterId)}
        currentCharacterName={
          characterList.find((c) => c.id === activeCharacterId)?.name ||
          bundle?.rigDefinition.name ||
          null
        }
        busy={characterImportBusy}
        onConfirm={handleConfirmCharacterImport}
        onClose={() => {
          if (!characterImportBusy) setPendingCharacterImport(null);
        }}
      />
    </div>
  );
}
