import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Contrast,
  Copy,
  Crop,
  Download,
  Eye,
  FileImage,
  FileUp,
  FlipHorizontal2,
  FoldVertical,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Search,
  Share2,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  UnfoldVertical,
  Unlink,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { InfoTip } from './InfoTip';
import { LayerLegendStrip } from './LayerLegendStrip';
import {
  LayerPickerModal,
  type LayerPickerFilterHint,
} from './LayerPickerModal';
import {
  ARM_INTENT_LABELS,
  auditStandardArmIntents,
  getAvailableAnglesFromCapabilities,
  getDefaultAngleFromCapabilities,
  resolveArmPoseForIntent,
} from '../rig/armResolver';
import { DEFAULT_EXPRESSION, HEAD_ANGLE_LABELS } from '../rig/defaultProfiles';
import {
  autoDetectVariantFoldersByView,
  detectNestedBrowInEyesWarning,
  formatParsedTokensLabel,
  parseLayerNomenclature,
  scanEyeFolder,
  scanMouthFolder,
  scanSimpleFolder,
} from '../rig/nomenclature';
import {
  buildPsdFolderChecklistText,
  isBlueprintItemDetected,
  PSD_BLUEPRINT_TIERS,
} from '../rig/psdBlueprint';
import {
  detectVariantScopeFromPath,
  getContextualBaseSlotGroups,
  getContextualVariantFolderGroups,
  inferDefaultCustomParent,
  mergeTouchedVariantFolders,
  VARIANT_FIELD_GROUPS,
  VIEW_LABELS,
} from '../rig/contextualSlotPicker';
import {
  buildCompactInheritanceMatrix,
  buildUnifiedViewSections,
  classifyRawNodeSemantics,
  findFolderAssignableBaseSlot,
  type MontageFilterTag,
  type MontageNodeSemantics,
  type UnifiedVariantState,
  type UnifiedViewRow,
  type UnifiedViewSection,
} from '../rig/montageModel';
import { PsdSelectiveImportModal } from './PsdSelectiveImportModal';
import {
  applyAddRawImages,
  applyMergeExternalPsdLayers,
  applyMoveRawNode,
  applyRawPathDelete,
  applyRawPathDuplicate,
  applyRawPathRename,
  applyRawPathsDeleteBatch,
  applyReplaceRawLayerImage,
  applySilhouetteFilterToCanvas,
  applyTrimRawLayer,
  downloadNormalizedPsd,
  evaluatePsdStandardAudit,
  evaluateStrictOfficialPath,
  findMirrorPairSlot,
  findSharedTargetSlot,
  normalizeLayerPath,
  trimCanvasTransparentMargins,
} from '../rig/psdStandardTools';
import { downloadOfficialPsdTemplate } from '../rig/psdTemplateGenerator';
import {
  buildPsdTreeFromRawLayers,
  buildThumbnailsMap,
  collectAssignedRawPaths,
  evaluateCharacterReadiness,
  importPsdFile,
  inspectPsdFileLayers,
  rebuildBundleWithDefinition,
  type PsdImportMode,
  type PsdImportResult,
  type PsdInspectionResult,
  type PsdTreeNode,
} from '../rig/psdImporter';
import { paintRigStage } from '../rig/renderer';
import {
  autoComputePivotsForView,
  autoComputePivotsFromNodes,
  buildRigBundleFromRaw,
  createEmptyPngRigBundle,
  getCanonicalSlots,
  type RemapSlotSpec,
} from '../rig/rigLoader';
import { getNodeTripletInfo } from '../rig/slotMapping';
import type {
  CameraViewId,
  CustomRigSlotDef,
  CustomSlotDepth,
  CustomSlotParent,
  ExpressionState,
  HeadAngle,
  Pivot9,
  RigAssetBundle,
  RigDefinition,
  RigLayerViewScope,
  RigPoseProfile,
  VariantGroupAssignments,
} from '../types/rig';

interface PsdImporterViewProps {
  bundle: RigAssetBundle | null;
  activeCharacterId: string;
  profile: RigPoseProfile;
  lastImport: PsdImportResult | null;
  onImportComplete: (result: PsdImportResult) => void;
  onUpdateBundleAndDef: (nextBundle: RigAssetBundle) => void;
  onSaveCharacter: (
    name: string,
    mode: PsdImportMode,
    bundleToSave: RigAssetBundle
  ) => Promise<void>;
  onReturnToStudio: () => void;
}

type CenterTab = 'selection' | 'summary';
type SummaryFilterMode = 'all' | 'missing' | 'variants' | 'custom';

const PARENT_OPTIONS: Array<{ id: CustomSlotParent; label: string; defaultAxis: 'head' | 'body' }> = [
  { id: 'headBase', label: 'Cabeza Base (headBase)', defaultAxis: 'head' },
  { id: 'frontHair', label: 'Cabello Frontal (frontHair)', defaultAxis: 'head' },
  { id: 'faceGroup', label: 'Bloque Facial (faceGroup)', defaultAxis: 'head' },
  { id: 'neck', label: 'Cuello (neck)', defaultAxis: 'head' },
  { id: 'torso', label: 'Torso (torso)', defaultAxis: 'body' },
  { id: 'armRight', label: 'Brazo Derecho (armRight)', defaultAxis: 'body' },
  { id: 'armLeft', label: 'Brazo Izquierdo (armLeft)', defaultAxis: 'body' },
  { id: 'legs', label: 'Piernas (legs)', defaultAxis: 'body' },
  { id: 'root', label: 'Raíz del Personaje (root)', defaultAxis: 'body' },
];

const DEPTH_OPTIONS: Array<{ id: CustomSlotDepth; label: string }> = [
  { id: 'frontMost', label: 'Encima de todo (Front Most)' },
  { id: 'aboveParent', label: 'Encima del padre (Above Parent)' },
  { id: 'behindParent', label: 'Detrás del padre (Behind Parent)' },
  { id: 'backMost', label: 'Detrás de todo (Back Most)' },
];

const VIEW_OPTIONS: Array<{ id: HeadAngle; label: string }> = [
  { id: 'q3', label: '3/4' },
  { id: 'fr', label: 'Frontal 0' },
  { id: 'profile', label: 'Perfil 90°' },
  { id: 'back34', label: 'Espalda 3/4' },
  { id: 'back0', label: 'Espalda 0' },
];

const VARIANT_CARDS: Array<{
  field: keyof VariantGroupAssignments;
  title: string;
  subtitle: string;
  kind: 'mouth' | 'eye' | 'simple';
}> = [
  {
    field: 'mouthFolder',
    title: 'Bocas (Mouth & Lip-Sync)',
    subtitle: 'Carpeta con bocas de reposo y/o subcarpetas A–H (Neutral, Smirk, Teeth, Wide-Open, Downward o cualquier nombre)',
    kind: 'mouth',
  },
  {
    field: 'eyesLeftFolder',
    title: 'Ojo Izquierdo (Eye-Left)',
    subtitle: 'En Frontal se espeja al derecho si falta Eye-Right (y viceversa); en 3/4 es el ojo cercano',
    kind: 'eye',
  },
  {
    field: 'eyesRightFolder',
    title: 'Ojo Derecho (Eye-Right · Opcional)',
    subtitle: 'En Frontal solo si es asimétrico o si solo dibujaste el derecho (se espeja al izquierdo); en 3/4 es el ojo lejano',
    kind: 'eye',
  },
  {
    field: 'browsLeftFolder',
    title: 'Ceja Izquierda (Brow-Left · Fuera de Ojos)',
    subtitle: 'Carpeta hermana fuera de Eye-Left. En Frontal, el lado faltante se espeja automáticamente',
    kind: 'simple',
  },
  {
    field: 'browsRightFolder',
    title: 'Ceja Derecha (Brow-Right · Opcional)',
    subtitle: 'En Frontal, si falta un lado (Left o Right) se espeja el que exista como capa independiente',
    kind: 'simple',
  },
  {
    field: 'armsLeftBehindFolder',
    title: 'Brazo Izquierdo · Detrás (Arm-Left-Under)',
    subtitle: 'Detrás del torso; en Frontal se espeja al derecho si falta (sin afectar 3/4)',
    kind: 'simple',
  },
  {
    field: 'armsLeftFrontFolder',
    title: 'Brazo Izquierdo · Delante (Arm-Left-Over)',
    subtitle: 'Delante del torso; en Frontal se espeja al derecho si falta (sin afectar 3/4)',
    kind: 'simple',
  },
  {
    field: 'armsRightBehindFolder',
    title: 'Brazo Derecho · Detrás (Arm-Right-Under)',
    subtitle: 'Detrás del torso; en Frontal se espeja al izquierdo si falta (sin afectar 3/4)',
    kind: 'simple',
  },
  {
    field: 'armsRightFrontFolder',
    title: 'Brazo Derecho · Delante (Arm-Right-Over)',
    subtitle: 'Delante del torso; en Frontal se espeja al izquierdo si falta (sin afectar 3/4)',
    kind: 'simple',
  },
  {
    field: 'handsLeftFolder',
    title: 'Manos Izquierdas (Opcional)',
    subtitle: 'En Frontal se espejan al lado opuesto si solo hay un lado; si no, van unidas al antebrazo',
    kind: 'simple',
  },
  {
    field: 'handsRightFolder',
    title: 'Manos Derechas (Opcional)',
    subtitle: 'En Frontal se espejan al lado izquierdo si solo hay manos derechas (sin afectar 3/4)',
    kind: 'simple',
  },
];

function inferCanonicalSlotFilterHint(
  internalPath: string,
  defaultRawPath: string,
  label: string,
  allowShared = false
): LayerPickerFilterHint {
  const parsed = parseLayerNomenclature(defaultRawPath);
  const view: RigLayerViewScope = internalPath.startsWith('Frt/')
    ? 'fr'
    : internalPath.startsWith('Aren/')
      ? 'q3'
      : internalPath.startsWith('Prof/')
        ? 'profile'
        : internalPath.startsWith('Back34/')
          ? 'back34'
          : internalPath.startsWith('Back0/')
            ? 'back0'
            : 'shared';
  const side: LayerPickerFilterHint['side'] =
    parsed.side === 'left' || parsed.side === 'near'
      ? 'Left'
      : parsed.side === 'right' || parsed.side === 'far'
        ? 'Right'
        : undefined;
  const roles: LayerPickerFilterHint['roles'] =
    parsed.role !== 'custom'
      ? parsed.role === 'hair'
        ? ['hair', 'middleLock', 'secondary']
        : parsed.role === 'arm' || parsed.role === 'upperArm' || parsed.role === 'forearm'
          ? ['upperArm', 'forearm', 'arm']
          : [parsed.role]
      : undefined;
  return {
    view,
    allowShared,
    ...(roles ? { roles } : {}),
    ...(side ? { side } : {}),
    label: label.split(' (')[0],
  };
}

function inferVariantFilterHint(field: keyof VariantGroupAssignments, title: string): LayerPickerFilterHint {
  switch (field) {
    case 'mouthFolder':
      return { roles: ['mouth'], label: title };
    case 'eyesLeftFolder':
      return { roles: ['eye'], side: 'Left', label: 'Ojo Izq / Cercano' };
    case 'eyesRightFolder':
      return { roles: ['eye'], side: 'Right', label: 'Ojo Der / Lejano' };
    case 'browsLeftFolder':
      return { roles: ['brow'], side: 'Left', label: 'Ceja Izq / Cercana' };
    case 'browsRightFolder':
      return { roles: ['brow'], side: 'Right', label: 'Ceja Der / Lejana' };
    case 'armsLeftBehindFolder':
      return { roles: ['arm', 'upperArm', 'forearm'], side: 'Left', armPass: 'Behind', label: 'Brazo Izq Under' };
    case 'armsLeftFrontFolder':
      return { roles: ['arm', 'upperArm', 'forearm'], side: 'Left', armPass: 'Front', label: 'Brazo Izq Over' };
    case 'armsRightBehindFolder':
      return { roles: ['arm', 'upperArm', 'forearm'], side: 'Right', armPass: 'Behind', label: 'Brazo Der Under' };
    case 'armsRightFrontFolder':
      return { roles: ['arm', 'upperArm', 'forearm'], side: 'Right', armPass: 'Front', label: 'Brazo Der Over' };
    case 'handsLeftFolder':
      return { roles: ['hand', 'arm'], side: 'Left', label: 'Manos Izq' };
    case 'handsRightFolder':
      return { roles: ['hand', 'arm'], side: 'Right', label: 'Manos Der' };
    default:
      return {};
  }
}

export function PsdImporterView({
  bundle,
  activeCharacterId,
  profile,
  lastImport,
  onImportComplete,
  onUpdateBundleAndDef,
  onSaveCharacter,
  onReturnToStudio,
}: PsdImporterViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const slotPngInputRef = useRef<HTMLInputElement | null>(null);
  const treePngInputRef = useRef<HTMLInputElement | null>(null);
  const treeReplacePngInputRef = useRef<HTMLInputElement | null>(null);
  const treePsdInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSlotRef = useRef<{ internalPath: string; defaultRawPath: string } | null>(null);
  const pendingTreeFolderRef = useRef<string>('');
  const pendingReplaceLayerRef = useRef<string>('');
  const pendingPsdModalModeRef = useRef<{
    mode: 'import' | 'replace';
    targetFolder?: string;
    replacePath?: string;
  }>({ mode: 'import' });
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingChar, setSavingChar] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [importMode, setImportMode] = useState<PsdImportMode>(
    !bundle || !activeCharacterId ? 'new_character' : 'update_current'
  );
  const [characterNameInput, setCharacterNameInput] = useState<string>(
    bundle?.rigDefinition.name || 'Nuevo Personaje'
  );

  const [centerTab, setCenterTab] = useState<CenterTab>('summary');
  const [summaryFilter, setSummaryFilter] = useState<SummaryFilterMode>('all');
  const [expandedSubItems, setExpandedSubItems] = useState<Record<string, boolean>>({});
  const [quickAssignBaseSlot, setQuickAssignBaseSlot] = useState('');
  const [quickAssignVariantField, setQuickAssignVariantField] = useState<
    keyof VariantGroupAssignments | ''
  >('');
  const [quickAssignShowAllBase, setQuickAssignShowAllBase] = useState(false);
  const [quickAssignShowAllVariant, setQuickAssignShowAllVariant] = useState(false);
  const [expandedSummaryGroups, setExpandedSummaryGroups] = useState<Record<string, boolean>>({});
  const [showInlineCustomForm, setShowInlineCustomForm] = useState(false);
  const [slotSearch, setSlotSearch] = useState('');
  const [showAuditDrawer, setShowAuditDrawer] = useState(false);
  const [showInheritanceMatrix, setShowInheritanceMatrix] = useState(false);
  const [showBlueprint, setShowBlueprint] = useState(!bundle);
  const [copiedTree, setCopiedTree] = useState(false);

  // Tree state
  const [treeSearch, setTreeSearch] = useState('');
  const [treeActiveTags, setTreeActiveTags] = useState<MontageFilterTag[]>([]);
  const [treeOnlyUnassigned, setTreeOnlyUnassigned] = useState(false);
  const [treeOnlyCustom, setTreeOnlyCustom] = useState(false);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [selectedTreeNode, setSelectedTreeNode] = useState<{
    type: 'folder' | 'layer';
    path: string;
    name: string;
  } | null>(null);

  // Custom slot builder state
  const [customLabel, setCustomLabel] = useState('');
  const [customSourceKind, setCustomSourceKind] = useState<'layer' | 'folder'>('layer');
  const [customSourcePath, setCustomSourcePath] = useState('');
  const [customParent, setCustomParent] = useState<CustomSlotParent>('headBase');
  const [customAxis, setCustomAxis] = useState<'head' | 'body'>('head');
  const [customDepth, setCustomDepth] = useState<CustomSlotDepth>('aboveParent');
  const [customViewsMode, setCustomViewsMode] = useState<'all' | 'subset'>('all');
  const [customSelectedViews, setCustomSelectedViews] = useState<HeadAngle[]>(['q3', 'fr']);
  const [customPivot9, setCustomPivot9] = useState<Pivot9>('middle-center');
  const [pickerState, setPickerState] = useState<{
    kind: 'base' | 'variant' | 'custom';
    title: string;
    targetDescription?: string;
    currentPath: string;
    mode: 'layer' | 'folder';
    filterHint?: LayerPickerFilterHint;
    internalPath?: string;
    defaultRawPath?: string;
    variantField?: keyof VariantGroupAssignments;
    variantScope?: RigLayerViewScope;
  } | null>(null);

  // Assembled Live Preview state
  const [previewAng, setPreviewAng] = useState<HeadAngle>('fr');
  const [previewCam, setPreviewCam] = useState<CameraViewId>('bust');
  const [previewBlink, setPreviewBlink] = useState(false);
  const [previewOpenMouth, setPreviewOpenMouth] = useState(false);
  const [previewFlipX, setPreviewFlipX] = useState(false);
  const [previewSilhouette, setPreviewSilhouette] = useState(false);
  const [renameDraft, setRenameDraft] = useState<{
    path: string;
    isFolder: boolean;
    value: string;
  } | null>(null);
  const [renameCount, setRenameCount] = useState(0);
  const [psdStandardNotice, setPsdStandardNotice] = useState<string | null>(null);
  const [showAllPathIssues, setShowAllPathIssues] = useState(false);

  // Advanced layer tree management state
  const [virtualFolders, setVirtualFolders] = useState<string[]>([]);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [replaceMenuOpen, setReplaceMenuOpen] = useState(false);
  const [newFolderDraft, setNewFolderDraft] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'node'; path: string; name: string; isFolder: boolean }
    | { kind: 'unused'; count: number }
    | null
  >(null);
  const [selectivePsdModal, setSelectivePsdModal] = useState<{
    open: boolean;
    mode: 'import' | 'replace';
    inspected: PsdInspectionResult | null;
    targetFolder?: string;
    replacePath?: string;
  }>({ open: false, mode: 'import', inspected: null });

  // Local Montaje undo/redo, drag-and-drop & auto-trim state
  type TreeHistoryEntry = {
    bundle: RigAssetBundle;
    virtualFolders: string[];
    renameCount: number;
  };
  const [treeHistory, setTreeHistory] = useState<{
    past: TreeHistoryEntry[];
    future: TreeHistoryEntry[];
  }>({ past: [], future: [] });
  const [autoTrimOnUpload, setAutoTrimOnUpload] = useState(true);
  const [draggedTreeNode, setDraggedTreeNode] = useState<{
    path: string;
    isFolder: boolean;
  } | null>(null);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);

  useEffect(() => {
    setCharacterNameInput(bundle?.rigDefinition.name || 'Nuevo Personaje');
    if (!bundle) {
      setImportMode('new_character');
      setShowBlueprint(true);
    }
  }, [bundle?.rigDefinition.id, bundle?.rigDefinition.name, bundle]);

  // Reset local tree history when switching characters
  useEffect(() => {
    setTreeHistory({ past: [], future: [] });
  }, [bundle?.rigDefinition.id]);

  // Ensure previewAng points to an available view
  useEffect(() => {
    if (!bundle) return;
    const available = getAvailableAnglesFromCapabilities(bundle.capabilities);
    if (!available.includes(previewAng)) {
      setPreviewAng(getDefaultAngleFromCapabilities(bundle.capabilities));
    }
  }, [bundle, previewAng]);

  const thumbnails = useMemo(() => {
    if (!bundle) return {};
    if (lastImport && lastImport.rawLayers === bundle.rawLayers && Object.keys(lastImport.thumbnails).length > 0) {
      return lastImport.thumbnails;
    }
    return buildThumbnailsMap(bundle.rawImages);
  }, [lastImport, bundle]);

  const tree = useMemo<PsdTreeNode[]>(() => {
    if (!bundle) return [];
    if (
      virtualFolders.length === 0 &&
      lastImport &&
      lastImport.rawLayers === bundle.rawLayers &&
      lastImport.tree.length > 0
    ) {
      return lastImport.tree;
    }
    return buildPsdTreeFromRawLayers(bundle.rawLayers, thumbnails, virtualFolders);
  }, [lastImport, bundle, thumbnails, virtualFolders]);

  const allTreeFolderPaths = useMemo<string[]>(() => {
    const out: string[] = [];
    const walk = (nodes: PsdTreeNode[]) => {
      for (const n of nodes) {
        if (n.type === 'folder') {
          out.push(n.path);
          if (n.children) walk(n.children);
        }
      }
    };
    walk(tree);
    return out;
  }, [tree]);

  const rawPaths = useMemo(
    () => (bundle ? Object.keys(bundle.rawLayers).sort((a, b) => a.localeCompare(b)) : []),
    [bundle]
  );

  const nestedBrowWarnings = useMemo<string[]>(() => {
    if (!bundle) return [];
    const paths = new Set<string>();
    const eyeFoldersSet = new Set<string>();
    const addEyeFolder = (f?: string) => {
      const clean = f ? normalizeLayerPath(f) : '';
      if (clean) eyeFoldersSet.add(clean);
    };
    addEyeFolder(bundle.rigDefinition.variantFolders.eyesLeftFolder);
    addEyeFolder(bundle.rigDefinition.variantFolders.eyesRightFolder);
    if (bundle.rigDefinition.viewVariantFolders) {
      for (const vf of Object.values(bundle.rigDefinition.viewVariantFolders)) {
        addEyeFolder(vf?.eyesLeftFolder);
        addEyeFolder(vf?.eyesRightFolder);
      }
    }
    const eyeFoldersLower = Array.from(eyeFoldersSet).map((ef) => ef.toLowerCase());
    for (const rp of Object.keys(bundle.rawLayers)) {
      const rpLower = rp.toLowerCase();
      const segs = rpLower.split('/');
      const hasBrowLeaf = segs.some(
        (s) => s === 'brow' || s === 'brows' || s === 'eyebrow' || s === 'eyebrows' || s === 'ceja' || s === 'cejas'
      );
      if (!hasBrowLeaf) continue;
      const underAssignedEye = eyeFoldersLower.some((ef) => rpLower.startsWith(`${ef}/`));
      const underEyeSeg = segs
        .slice(0, -1)
        .some((s) => s === 'eye' || s === 'eyes' || s === 'eye-left' || s === 'eye-right' || s === 'eye-near' || s === 'eye-far' || s === 'eye-side' || s === 'ojo' || s === 'ojos');
      const underDetectedEye = Array.from(eyeFoldersSet).some(
        (ef) =>
          detectNestedBrowInEyesWarning(bundle.rawLayers, ef) &&
          rpLower.startsWith(`${ef.toLowerCase()}/`)
      );
      if (underAssignedEye || underDetectedEye || underEyeSeg) {
        paths.add(rp);
      }
    }
    return Array.from(paths);
  }, [bundle]);

  const canonicalSlots = useMemo(
    () =>
      bundle
        ? getCanonicalSlots(
            bundle.centerOffsetX,
            bundle.rigDefinition.viewAnchors.q3FarEarOffsetX
          )
        : [],
    [bundle]
  );

  // Set of raw layer paths actually consumed by the built rig (nodes, triplet siblings, variant folders, Ref-* anchors, custom slots/arms)
  const assignedRawPathSet = useMemo(() => {
    if (!bundle) return new Set<string>();
    return collectAssignedRawPaths(bundle);
  }, [bundle]);

  const unassignedRawPaths = useMemo(
    () => rawPaths.filter((rp) => !assignedRawPathSet.has(rp)),
    [rawPaths, assignedRawPathSet]
  );

  const customSourcePathSet = useMemo(() => {
    const out = new Set<string>();
    if (!bundle) return out;
    for (const cs of bundle.rigDefinition.customSlots) {
      for (const sp of cs.sourcePaths) out.add(sp);
    }
    return out;
  }, [bundle]);

  const readiness = useMemo(
    () => (bundle ? evaluateCharacterReadiness(bundle) : null),
    [bundle]
  );

  const unifiedSections = useMemo<UnifiedViewSection[]>(
    () => (bundle ? buildUnifiedViewSections(bundle, canonicalSlots) : []),
    [bundle, canonicalSlots]
  );

  const inheritanceMatrix = useMemo(
    () => buildCompactInheritanceMatrix(unifiedSections),
    [unifiedSections]
  );

  const nodeSemanticsCache = useMemo(() => {
    const cache = new Map<string, MontageNodeSemantics>();
    if (!bundle) return cache;
    const get = (path: string, isFolder: boolean): MontageNodeSemantics => {
      const k = `${isFolder ? 'F' : 'L'}:${path}`;
      let hit = cache.get(k);
      if (!hit) {
        hit = classifyRawNodeSemantics(path, isFolder, bundle, assignedRawPathSet);
        cache.set(k, hit);
      }
      return hit;
    };
    // Warm layers and folders referenced by tree
    for (const rp of rawPaths) {
      get(rp, false);
      const parts = rp.split('/');
      for (let i = 1; i < parts.length; i++) {
        get(parts.slice(0, i).join('/'), true);
      }
    }
    return cache;
  }, [bundle, rawPaths, assignedRawPathSet]);

  const getNodeSemantics = (path: string, isFolder: boolean): MontageNodeSemantics => {
    const k = `${isFolder ? 'F' : 'L'}:${path}`;
    return (
      nodeSemanticsCache.get(k) ||
      classifyRawNodeSemantics(path, isFolder, bundle!, assignedRawPathSet)
    );
  };

  // Paint Live Preview Canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !bundle) return;
    const caps = bundle.capabilities;
    const closedEye = caps.closedEyeStates[0] || caps.eyeStates[0] || 'Closed';
    const openEye =
      caps.eyeStates.find((st) => !caps.closedEyeStates.includes(st)) ||
      caps.eyeStates[0] ||
      'Open';
    const eyeState = previewBlink ? closedEye : openEye;

    const previewExpr: ExpressionState = {
      ...DEFAULT_EXPRESSION,
      ang: previewAng,
      view: previewCam,
      eyeR: eyeState,
      eyeL: eyeState,
      browR: caps.browStates[0] || 'Neutral',
      browL: caps.browStates[0] || 'Neutral',
      rest: caps.restingMouths[0] || 'Neutral',
      letter: caps.mouthLetters.includes('D') ? 'D' : caps.mouthLetters[0] || 'A',
      mouthMode:
        previewOpenMouth && caps.mouthCharts.length > 0
          ? caps.mouthCharts[0]
          : 'rest',
      armR:
        caps.armPosesRight.length > 0
          ? resolveArmPoseForIntent(caps, 'Right', previewAng === 'fr' ? 'rest' : 'point', undefined, previewAng)
          : bundle.rigDefinition.rigMode === 'aren_legacy'
            ? 'B.rest'
            : '',
      armL:
        caps.armPosesLeft.length > 0
          ? resolveArmPoseForIntent(caps, 'Left', previewAng === 'fr' ? 'rest' : 'palm', undefined, previewAng)
          : bundle.rigDefinition.rigMode === 'aren_legacy'
            ? 'F.rest'
            : '',
      flipX: previewFlipX,
    };

    paintRigStage(canvas, bundle, previewExpr, profile, {
      view: previewCam,
      showGizmo: false,
    });
    if (previewSilhouette) {
      applySilhouetteFilterToCanvas(canvas);
    }
  }, [bundle, profile, previewAng, previewCam, previewBlink, previewOpenMouth, previewFlipX, previewSilhouette]);

  const standardAudit = useMemo(
    () => (bundle ? evaluatePsdStandardAudit(bundle, virtualFolders) : null),
    [bundle, virtualFolders]
  );

  const pushHistoryAndApply = (
    nextBundle: RigAssetBundle,
    opts?: { nextVirtualFolders?: string[]; incrementChanges?: boolean }
  ) => {
    if (!bundle) return;
    setTreeHistory((prev) => ({
      past: [
        ...prev.past.slice(-24),
        { bundle, virtualFolders, renameCount },
      ],
      future: [],
    }));
    if (opts?.nextVirtualFolders !== undefined) {
      setVirtualFolders(opts.nextVirtualFolders);
    }
    if (opts?.incrementChanges !== false) {
      setRenameCount((c) => c + 1);
    }
    onUpdateBundleAndDef(nextBundle);
  };

  const handleTreeUndo = () => {
    if (!bundle || treeHistory.past.length === 0) return;
    const prevEntry = treeHistory.past[treeHistory.past.length - 1];
    setTreeHistory((prev) => ({
      past: prev.past.slice(0, -1),
      future: [{ bundle, virtualFolders, renameCount }, ...prev.future.slice(0, 24)],
    }));
    setVirtualFolders(prevEntry.virtualFolders);
    setRenameCount(prevEntry.renameCount);
    setSelectedTreeNode(null);
    setConfirmDelete(null);
    setError(null);
    onUpdateBundleAndDef(prevEntry.bundle);
    setPsdStandardNotice('Cambio deshecho.');
  };

  const handleTreeRedo = () => {
    if (!bundle || treeHistory.future.length === 0) return;
    const nextEntry = treeHistory.future[0];
    setTreeHistory((prev) => ({
      past: [...prev.past.slice(-24), { bundle, virtualFolders, renameCount }],
      future: prev.future.slice(1),
    }));
    setVirtualFolders(nextEntry.virtualFolders);
    setRenameCount(nextEntry.renameCount);
    setSelectedTreeNode(null);
    setConfirmDelete(null);
    setError(null);
    onUpdateBundleAndDef(nextEntry.bundle);
    setPsdStandardNotice('Cambio rehecho.');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          if (treeHistory.future.length > 0) {
            e.preventDefault();
            handleTreeRedo();
          }
        } else if (treeHistory.past.length > 0) {
          e.preventDefault();
          handleTreeUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        if (treeHistory.future.length > 0) {
          e.preventDefault();
          handleTreeRedo();
        }
      } else if (e.key === 'Escape') {
        if (addMenuOpen || replaceMenuOpen) {
          setAddMenuOpen(false);
          setReplaceMenuOpen(false);
          return;
        }
        if (
          !pickerState &&
          !selectivePsdModal &&
          !renameDraft &&
          newFolderDraft === null &&
          !confirmDelete &&
          selectedTreeNode
        ) {
          clearSelectedNode();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const syncTouchedVariants = (
    nextBundle: RigAssetBundle,
    touchedPaths: string[]
  ): RigAssetBundle => {
    const updatedDef = mergeTouchedVariantFolders(
      nextBundle.rigDefinition,
      nextBundle.rawLayers,
      touchedPaths,
      nextBundle.canvasWidth
    );
    if (!updatedDef) return nextBundle;
    return rebuildBundleWithDefinition(nextBundle, nextBundle.slotMap, updatedDef);
  };

  const focusTreePath = (targetPath: string, isFolderHint?: boolean) => {
    if (!targetPath) return;
    const clean = normalizeLayerPath(targetPath);
    if (!clean) return;
    const parts = clean.split('/').filter(Boolean);
    const isLayer =
      isFolderHint === undefined
        ? Boolean(bundle?.rawLayers[clean])
        : !isFolderHint;
    const foldersToExpand = isLayer ? parts.slice(0, -1) : parts;
    setTreeActiveTags([]);
    setTreeOnlyUnassigned(false);
    setTreeOnlyCustom(false);
    setTreeSearch('');
    setExpandedFolders((prev) => {
      const next = { ...prev };
      let acc = '';
      for (const p of foldersToExpand) {
        acc = acc ? `${acc}/${p}` : p;
        next[acc] = true;
      }
      return next;
    });
    setSelectedTreeNode({
      type: isLayer ? 'layer' : 'folder',
      path: clean,
      name: parts[parts.length - 1] || clean,
    });
    setCenterTab('selection');
    requestAnimationFrame(() => {
      const safe = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(clean) : clean.replace(/"/g, '\\"');
      const el = document.querySelector(`[data-tree-path="${safe}"]`);
      if (el && 'scrollIntoView' in el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  };

  const focusTreeFolder = (folderPath: string) => {
    focusTreePath(folderPath, true);
  };

  const handleToggleTreeTag = (tag: MontageFilterTag) => {
    if (tag === 'unused') {
      setTreeOnlyUnassigned((v) => !v);
      return;
    }
    setTreeActiveTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const expandAncestorPaths = (
    prev: Record<string, boolean>,
    targetPath: string,
    includeSelf: boolean
  ): Record<string, boolean> => {
    const parts = normalizeLayerPath(targetPath).split('/').filter(Boolean);
    const limit = includeSelf ? parts.length : parts.length - 1;
    if (limit <= 0) return prev;
    const next = { ...prev };
    for (let i = 1; i <= limit; i++) {
      next[parts.slice(0, i).join('/')] = true;
    }
    return next;
  };

  const pruneMaterializedVirtualFolders = (
    list: string[],
    rawLayerKeys: string[]
  ): string[] => {
    if (list.length === 0) return list;
    return Array.from(
      new Set(
        list
          .map(normalizeLayerPath)
          .filter(
            (fp) =>
              Boolean(fp) &&
              !rawLayerKeys.some((k) => k === fp || k.startsWith(`${fp}/`))
          )
      )
    );
  };

  const remapVirtualFolderList = (
    list: string[],
    oldPath: string,
    newPath: string,
    rawLayers: RigAssetBundle['rawLayers']
  ): string[] => {
    const mapped = list.map((rawFp) => {
      const fp = normalizeLayerPath(rawFp);
      if (fp === oldPath) return newPath;
      if (fp.startsWith(`${oldPath}/`)) return `${newPath}${fp.slice(oldPath.length)}`;
      return fp;
    });
    return pruneMaterializedVirtualFolders(mapped, Object.keys(rawLayers));
  };

  const handleApplyNodeRename = (oldPath: string, newPath: string, isFolder: boolean) => {
    if (!bundle) return;
    setError(null);
    const cleanOld = normalizeLayerPath(oldPath);
    const clean = normalizeLayerPath(newPath);
    if (!clean || !cleanOld || clean === cleanOld) {
      setRenameDraft(null);
      return;
    }
    if (isFolder && clean.startsWith(`${cleanOld}/`)) {
      setError('No puedes mover una carpeta dentro de sí misma.');
      setRenameDraft(null);
      return;
    }
    const renamedBundle = applyRawPathRename(bundle, cleanOld, clean, isFolder);
    const nextVirtual = isFolder
      ? remapVirtualFolderList(virtualFolders, cleanOld, clean, renamedBundle.rawLayers)
      : undefined;
    if (renamedBundle === bundle) {
      const virtualChanged =
        nextVirtual !== undefined &&
        (nextVirtual.length !== virtualFolders.length ||
          nextVirtual.some((fp, i) => fp !== virtualFolders[i]));
      if (!virtualChanged) {
        setRenameDraft(null);
        return;
      }
    }
    const touched = isFolder
      ? Object.keys(renamedBundle.rawLayers).filter(
          (k) => k === clean || k.startsWith(`${clean}/`)
        )
      : [clean];
    const nextBundle =
      renamedBundle === bundle ? bundle : syncTouchedVariants(renamedBundle, touched);
    pushHistoryAndApply(nextBundle, { nextVirtualFolders: nextVirtual });
    setRenameDraft(null);
    setExpandedFolders((prev) => expandAncestorPaths(prev, clean, isFolder));
    setSelectedTreeNode({
      type: isFolder ? 'folder' : 'layer',
      path: clean,
      name: clean.split('/').pop() || clean,
    });
    setPsdStandardNotice(
      `Ruta corregida a "${clean}". Los avisos se actualizan al instante; pulsa «Guardar Personaje» para conservar los cambios.`
    );
  };

  const handleMoveNodeToFolder = (sourcePath: string, targetFolder: string, isFolder: boolean) => {
    if (!bundle) return;
    setError(null);
    const cleanSrc = normalizeLayerPath(sourcePath);
    const cleanTarget = normalizeLayerPath(targetFolder);
    if (!cleanSrc) return;
    const isVirtualOnlyFolder =
      isFolder &&
      virtualFolders.some((fp) => {
        const nf = normalizeLayerPath(fp);
        return nf === cleanSrc || nf.startsWith(`${cleanSrc}/`);
      }) &&
      !Object.keys(bundle.rawLayers).some((k) => k === cleanSrc || k.startsWith(`${cleanSrc}/`));

    if (isVirtualOnlyFolder) {
      const leaf = cleanSrc.split('/').pop() || cleanSrc;
      const nextPath = cleanTarget ? `${cleanTarget}/${leaf}` : leaf;
      if (nextPath === cleanSrc) return;
      if (cleanTarget === cleanSrc || cleanTarget.startsWith(`${cleanSrc}/`)) {
        setError('No puedes mover una carpeta dentro de sí misma.');
        return;
      }
      const nextLower = nextPath.toLowerCase();
      const collidesVirtual = virtualFolders.some((fp) => {
        const nf = normalizeLayerPath(fp);
        if (nf === cleanSrc || nf.startsWith(`${cleanSrc}/`)) return false;
        return nf.toLowerCase() === nextLower || nf.toLowerCase().startsWith(`${nextLower}/`);
      });
      const collidesLayer = Object.keys(bundle.rawLayers).some((k) => {
        const kl = k.toLowerCase();
        return kl === nextLower || kl.startsWith(`${nextLower}/`);
      });
      if (collidesVirtual || collidesLayer) {
        setError(`Ya existe una carpeta llamada "${leaf}" en "${cleanTarget || 'raíz'}".`);
        return;
      }
      const nextVirtual = remapVirtualFolderList(virtualFolders, cleanSrc, nextPath, bundle.rawLayers);
      setTreeHistory((prev) => ({
        past: [...prev.past.slice(-24), { bundle, virtualFolders, renameCount }],
        future: [],
      }));
      setVirtualFolders(nextVirtual);
      setExpandedFolders((prev) => expandAncestorPaths(prev, nextPath, true));
      setSelectedTreeNode({ type: 'folder', path: nextPath, name: leaf });
      setPsdStandardNotice(`Carpeta movida a "${nextPath}".`);
      return;
    }

    const res = applyMoveRawNode(bundle, cleanSrc, cleanTarget, isFolder);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (!res.movedPath) return;
    const moved = res.movedPath;
    const nextVirtual = isFolder
      ? remapVirtualFolderList(virtualFolders, cleanSrc, moved, res.bundle.rawLayers)
      : undefined;
    const touched = isFolder
      ? Object.keys(res.bundle.rawLayers).filter((k) => k === moved || k.startsWith(`${moved}/`))
      : [moved];
    pushHistoryAndApply(syncTouchedVariants(res.bundle, touched), {
      nextVirtualFolders: nextVirtual,
    });
    setExpandedFolders((prev) => expandAncestorPaths(prev, moved, isFolder));
    setSelectedTreeNode({
      type: isFolder ? 'folder' : 'layer',
      path: moved,
      name: moved.split('/').pop() || moved,
    });
    setPsdStandardNotice(`Movido a "${moved}".`);
  };

  const handleTrimSelectedLayer = (targetPath: string) => {
    if (!bundle) return;
    const prev = bundle.rawLayers[targetPath];
    if (!prev) return;
    const res = applyTrimRawLayer(bundle, targetPath);
    if (!res.trimmed) {
      setPsdStandardNotice(`"${prev.name}" ya no tiene márgenes transparentes por recortar.`);
      return;
    }
    const next = res.bundle.rawLayers[targetPath];
    pushHistoryAndApply(res.bundle);
    setPsdStandardNotice(
      `Recortado "${prev.name}": ${prev.w}×${prev.h} → ${next.w}×${next.h}px (posición intacta).`
    );
  };

  const handleSetAllFoldersExpanded = (isOpen: boolean) => {
    const next: Record<string, boolean> = {};
    for (const fp of allTreeFolderPaths) next[fp] = isOpen;
    setExpandedFolders(next);
  };

  const handleCreateFolder = (rawFolderName: string) => {
    if (!bundle) return;
    setError(null);
    const clean = normalizeLayerPath(rawFolderName);
    if (!clean) {
      setNewFolderDraft(null);
      return;
    }
    const parts = clean.split('/').filter(Boolean);
    const existsAlready =
      virtualFolders.some((fp) => normalizeLayerPath(fp).toLowerCase() === clean.toLowerCase()) ||
      allTreeFolderPaths.some((fp) => fp.toLowerCase() === clean.toLowerCase());
    if (!existsAlready) {
      setTreeHistory((prev) => ({
        past: [...prev.past.slice(-24), { bundle, virtualFolders, renameCount }],
        future: [],
      }));
      setVirtualFolders((prev) => Array.from(new Set([...prev, clean])));
    }
    setExpandedFolders((prev) => expandAncestorPaths(prev, clean, true));
    setSelectedTreeNode({
      type: 'folder',
      path: clean,
      name: parts[parts.length - 1] || clean,
    });
    setNewFolderDraft(null);
    setAddMenuOpen(false);
    setPsdStandardNotice(
      existsAlready
        ? `La carpeta "${clean}" ya existe.`
        : `Carpeta "${clean}" creada. Sube PNG/WebP o importa capas desde un .PSD dentro de ella.`
    );
  };

  const handleConfirmDeleteNode = (target: { path: string; isFolder: boolean }) => {
    if (!bundle) return;
    setError(null);
    const cleanTarget = normalizeLayerPath(target.path);
    const nextVirtual = target.isFolder
      ? virtualFolders.filter((rawFp) => {
          const fp = normalizeLayerPath(rawFp);
          return fp !== cleanTarget && !fp.startsWith(`${cleanTarget}/`);
        })
      : undefined;
    const nextBundle = applyRawPathDelete(bundle, cleanTarget, target.isFolder);
    if (nextBundle !== bundle) {
      pushHistoryAndApply(nextBundle, { nextVirtualFolders: nextVirtual });
    } else if (nextVirtual !== undefined && nextVirtual.length !== virtualFolders.length) {
      setTreeHistory((prev) => ({
        past: [...prev.past.slice(-24), { bundle, virtualFolders, renameCount }],
        future: [],
      }));
      setVirtualFolders(nextVirtual);
    }
    clearSelectedNode();
    setConfirmDelete(null);
    setPsdStandardNotice(
      target.isFolder
        ? `Carpeta "${cleanTarget}" eliminada.`
        : `Capa "${cleanTarget.split('/').pop()}" eliminada.`
    );
  };

  const handleConfirmCleanUnused = () => {
    if (!bundle || unassignedRawPaths.length === 0) {
      setConfirmDelete(null);
      return;
    }
    const count = unassignedRawPaths.length;
    const nextBundle = applyRawPathsDeleteBatch(bundle, unassignedRawPaths);
    pushHistoryAndApply(nextBundle);
    clearSelectedNode();
    setConfirmDelete(null);
    setTreeOnlyUnassigned(false);
    setPsdStandardNotice(`Se eliminaron ${count} capa${count === 1 ? '' : 's'} en desuso.`);
  };

  const handleDuplicateNode = (path: string, isFolder: boolean) => {
    if (!bundle) return;
    setError(null);
    const clean = normalizeLayerPath(path);
    const res = applyRawPathDuplicate(bundle, clean, isFolder);
    if (res.bundle === bundle) return;
    const dupVirtual = isFolder
      ? Array.from(
          new Set([
            ...virtualFolders,
            ...virtualFolders
              .map(normalizeLayerPath)
              .filter((fp) => fp.startsWith(`${clean}/`))
              .map((fp) => `${res.newPath}${fp.slice(clean.length)}`),
          ])
        )
      : undefined;
    pushHistoryAndApply(res.bundle, { nextVirtualFolders: dupVirtual });
    setExpandedFolders((prev) => expandAncestorPaths(prev, res.newPath, isFolder));
    setSelectedTreeNode({
      type: isFolder ? 'folder' : 'layer',
      path: res.newPath,
      name: res.newPath.split('/').pop() || res.newPath,
    });
    setPsdStandardNotice(`Duplicado como "${res.newPath}".`);
  };

  const decodeImageFileToCanvas = (file: File): Promise<HTMLCanvasElement> =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        if (
          img.naturalWidth <= 0 ||
          img.naturalHeight <= 0 ||
          img.naturalWidth > 8192 ||
          img.naturalHeight > 8192
        ) {
          URL.revokeObjectURL(url);
          reject(
            new Error(
              `Dimensiones inválidas en "${file.name}" (${img.naturalWidth}×${img.naturalHeight}px).`
            )
          );
          return;
        }
        const off = document.createElement('canvas');
        off.width = img.naturalWidth;
        off.height = img.naturalHeight;
        off.getContext('2d')?.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        resolve(off);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`No se pudo leer "${file.name}". Usa PNG o WebP.`));
      };
      img.src = url;
    });

  const handleUploadTreePngs = async (files: FileList | null, targetFolder: string) => {
    if (!bundle || !files || files.length === 0) return;
    setError(null);
    try {
      const items: Array<{
        folderPath?: string;
        name: string;
        image: HTMLCanvasElement;
        w: number;
        h: number;
        x?: number;
        y?: number;
      }> = [];
      let trimmedCount = 0;
      for (const file of Array.from(files)) {
        const rawCanvas = await decodeImageFileToCanvas(file);
        if (autoTrimOnUpload) {
          const trimRes = trimCanvasTransparentMargins(rawCanvas);
          if (trimRes && trimRes.trimmed) {
            trimmedCount += 1;
            items.push({
              folderPath: targetFolder || undefined,
              name: file.name,
              image: trimRes.canvas,
              w: trimRes.w,
              h: trimRes.h,
              x: trimRes.offsetX,
              y: trimRes.offsetY,
            });
            continue;
          }
        }
        items.push({
          folderPath: targetFolder || undefined,
          name: file.name,
          image: rawCanvas,
          w: rawCanvas.width,
          h: rawCanvas.height,
        });
      }
      const res = applyAddRawImages(bundle, items);
      const nextVirtual = pruneMaterializedVirtualFolders(
        virtualFolders,
        Object.keys(res.bundle.rawLayers)
      );
      pushHistoryAndApply(syncTouchedVariants(res.bundle, res.addedPaths), {
        nextVirtualFolders: nextVirtual,
      });
      if (targetFolder) {
        setExpandedFolders((prev) => expandAncestorPaths(prev, targetFolder, true));
      }
      if (res.addedPaths[0]) {
        const p = res.addedPaths[res.addedPaths.length - 1];
        setSelectedTreeNode({ type: 'layer', path: p, name: p.split('/').pop() || p });
      }
      setPsdStandardNotice(
        `Añadid${items.length === 1 ? 'a 1 capa' : `as ${items.length} capas`}${targetFolder ? ` en "${targetFolder}"` : ''}${trimmedCount > 0 ? ` (${trimmedCount} recortada${trimmedCount === 1 ? '' : 's'})` : ''}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al subir imágenes.');
    }
  };

  const handleReplaceLayerFromPng = async (targetPath: string, file: File | undefined) => {
    if (!bundle || !file || !targetPath) return;
    setError(null);
    try {
      const rawCanvas = await decodeImageFileToCanvas(file);
      const trimRes = autoTrimOnUpload ? trimCanvasTransparentMargins(rawCanvas) : null;
      const finalImg = trimRes && trimRes.trimmed ? trimRes.canvas : rawCanvas;
      const nextBundle = applyReplaceRawLayerImage(bundle, targetPath, {
        image: finalImg,
        x: trimRes && trimRes.trimmed ? trimRes.offsetX : undefined,
        y: trimRes && trimRes.trimmed ? trimRes.offsetY : undefined,
        w: finalImg.width,
        h: finalImg.height,
        adoptBounds: Boolean(trimRes && trimRes.trimmed),
      });
      pushHistoryAndApply(nextBundle);
      setReplaceMenuOpen(false);
      setPsdStandardNotice(
        `Capa "${targetPath.split('/').pop()}" reemplazada desde "${file.name}"${trimRes && trimRes.trimmed ? ' (recortada)' : ''}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al reemplazar la capa.');
    }
  };

  const handleOpenSelectivePsdPicker = (opts: {
    mode: 'import' | 'replace';
    targetFolder?: string;
    replacePath?: string;
  }) => {
    pendingPsdModalModeRef.current = opts;
    setAddMenuOpen(false);
    setReplaceMenuOpen(false);
    treePsdInputRef.current?.click();
  };

  const handleSelectivePsdFileSelected = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.psd')) {
      setError('Selecciona un archivo con extensión .psd.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const inspected = await inspectPsdFileLayers(file);
      const ctx = pendingPsdModalModeRef.current;
      setSelectivePsdModal({
        open: true,
        mode: ctx.mode,
        inspected,
        targetFolder: ctx.targetFolder,
        replacePath: ctx.replacePath,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo inspeccionar el archivo .PSD.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmSelectiveImport = (opts: {
    selectedPaths: string[];
    targetFolder?: string;
    overwriteExisting: boolean;
  }) => {
    if (!bundle || !selectivePsdModal.inspected) return;
    const res = applyMergeExternalPsdLayers(
      bundle,
      selectivePsdModal.inspected,
      opts.selectedPaths,
      {
        targetFolder: opts.targetFolder,
        overwriteExisting: opts.overwriteExisting,
      }
    );
    const nextVirtual = pruneMaterializedVirtualFolders(
      virtualFolders,
      Object.keys(res.bundle.rawLayers)
    );
    pushHistoryAndApply(syncTouchedVariants(res.bundle, res.importedPaths), {
      nextVirtualFolders: nextVirtual,
    });
    if (opts.targetFolder) {
      setExpandedFolders((prev) => expandAncestorPaths(prev, opts.targetFolder!, true));
    }
    if (res.importedPaths[0]) {
      const p = res.importedPaths[0];
      setSelectedTreeNode({ type: 'layer', path: p, name: p.split('/').pop() || p });
    }
    setSelectivePsdModal({ open: false, mode: 'import', inspected: null });
    setPsdStandardNotice(
      `Se importaron ${res.importedPaths.length} capa${res.importedPaths.length === 1 ? '' : 's'} desde "${selectivePsdModal.inspected.fileName}".`
    );
  };

  const handleConfirmSelectiveReplace = (opts: {
    sourcePath: string;
    adoptBounds: boolean;
  }) => {
    if (!bundle || !selectivePsdModal.inspected || !selectivePsdModal.replacePath) return;
    const srcMeta = selectivePsdModal.inspected.rawLayers[opts.sourcePath];
    const srcImg = selectivePsdModal.inspected.rawImages[opts.sourcePath];
    if (!srcMeta || !srcImg) return;
    const nextBundle = applyReplaceRawLayerImage(bundle, selectivePsdModal.replacePath, {
      image: srcImg,
      x: srcMeta.x,
      y: srcMeta.y,
      w: srcMeta.w,
      h: srcMeta.h,
      adoptBounds: opts.adoptBounds,
    });
    pushHistoryAndApply(nextBundle);
    setSelectivePsdModal({ open: false, mode: 'import', inspected: null });
    setPsdStandardNotice(
      `Capa "${selectivePsdModal.replacePath.split('/').pop()}" reemplazada por "${srcMeta.name}".`
    );
  };

  const handleMirrorSlotToPair = (internalPath: string, rawPath: string) => {
    if (!bundle || !rawPath) return;
    const pairSlot = findMirrorPairSlot(internalPath);
    if (!pairSlot) return;
    const nextMap = { ...bundle.slotMap, [pairSlot]: rawPath };
    applyDefinitionUpdate(bundle.rigDefinition, nextMap);
    setPsdStandardNotice(`Pieza espejada/copiada al par simétrico: ${pairSlot}.`);
  };

  const handleShareSlotAcrossViews = (internalPath: string, rawPath: string) => {
    if (!bundle || !rawPath) return;
    const sharedSlot = findSharedTargetSlot(internalPath);
    if (!sharedSlot) return;
    const nextMap = { ...bundle.slotMap, [sharedSlot]: rawPath };
    applyDefinitionUpdate(bundle.rigDefinition, nextMap);
    setPsdStandardNotice(`Pieza compartida en base común: ${sharedSlot}.`);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.psd')) {
      setError('Por favor selecciona un archivo con extensión .psd.');
      return;
    }
    setError(null);
    setSaveFeedback(null);
    setLoading(true);
    try {
      const effectiveMode: PsdImportMode = bundle ? importMode : 'new_character';
      const cleanName =
        effectiveMode === 'new_character'
          ? characterNameInput !== 'Nuevo Personaje' && characterNameInput.trim()
            ? characterNameInput.trim()
            : file.name.replace(/\.psd$/i, '')
          : characterNameInput.trim() || bundle?.rigDefinition.name || file.name.replace(/\.psd$/i, '');

      const result = await importPsdFile(file, {
        mode: effectiveMode,
        characterName: cleanName,
        previousBundle: effectiveMode === 'update_current' ? bundle : null,
        fallbackBaseBundle: null,
      });

      setCharacterNameInput(result.characterName);
      if (effectiveMode === 'new_character' || !bundle) {
        setPreviewAng(getDefaultAngleFromCapabilities(result.bundle.capabilities));
      }
      onImportComplete(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al procesar el archivo PSD.');
    } finally {
      setLoading(false);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files?.[0]);
  };

  const applyDefinitionUpdate = (
    nextDef: RigDefinition,
    nextSlotMap: Record<string, string> = bundle?.slotMap || {}
  ) => {
    if (!bundle) return;
    const rebuilt = rebuildBundleWithDefinition(bundle, nextSlotMap, nextDef);
    pushHistoryAndApply(rebuilt, { incrementChanges: false });
  };

  const handleRemapChange = (internalPath: string, newRawPath: string) => {
    if (!bundle) return;
    const nextMap = { ...bundle.slotMap };
    if (newRawPath === '') {
      delete nextMap[internalPath];
    } else {
      nextMap[internalPath] = newRawPath;
    }
    applyDefinitionUpdate(bundle.rigDefinition, nextMap);
  };

  const handleStartEmptyPngRig = () => {
    const cleanName = characterNameInput.trim() || 'Nuevo Personaje PNG';
    const emptyBundle = createEmptyPngRigBundle(cleanName);
    setError(null);
    setImportMode('new_character');
    setShowBlueprint(false);
    setCenterTab('summary');
    setSummaryFilter('all');
    onUpdateBundleAndDef(emptyBundle);
  };

  const handleTriggerSlotPngUpload = (internalPath: string, defaultRawPath: string) => {
    pendingSlotRef.current = { internalPath, defaultRawPath };
    slotPngInputRef.current?.click();
  };

  const handleUploadPngToSlot = (internalPath: string, defaultRawPath: string, file: File) => {
    if (!bundle) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (
        img.naturalWidth <= 0 ||
        img.naturalHeight <= 0 ||
        img.naturalWidth > 8192 ||
        img.naturalHeight > 8192
      ) {
        URL.revokeObjectURL(url);
        setError(`Dimensiones inválidas en "${file.name}" (${img.naturalWidth}×${img.naturalHeight}px). Máximo 8192×8192px.`);
        return;
      }
      const isFirstLayer = Object.keys(bundle.rawLayers).length === 0;
      const nextCanvasW = isFirstLayer ? img.naturalWidth || bundle.canvasWidth : bundle.canvasWidth;
      const nextCanvasH = isFirstLayer ? img.naturalHeight || bundle.canvasHeight : bundle.canvasHeight;
      const rawPath = defaultRawPath || `PNG/${internalPath}`;
      const nextRawLayers = {
        ...bundle.rawLayers,
        [rawPath]: {
          path: rawPath,
          name: rawPath.split('/').pop() || file.name,
          x: 0,
          y: 0,
          w: img.naturalWidth,
          h: img.naturalHeight,
          zIndex: Object.keys(bundle.rawLayers).length,
        },
      };
      const offscreen = document.createElement('canvas');
      offscreen.width = img.naturalWidth;
      offscreen.height = img.naturalHeight;
      const octx = offscreen.getContext('2d');
      octx?.drawImage(img, 0, 0);
      const nextRawImages = { ...bundle.rawImages, [rawPath]: offscreen };
      const nextSlotMap = { ...bundle.slotMap, [internalPath]: rawPath };
      const rebuilt = buildRigBundleFromRaw(
        bundle.sourceName,
        bundle.isPsd,
        nextCanvasW,
        nextCanvasH,
        nextRawLayers,
        nextRawImages,
        nextSlotMap,
        bundle.rigDefinition
      );
      URL.revokeObjectURL(url);
      pushHistoryAndApply(rebuilt);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError(`No se pudo cargar la imagen "${file.name}". Usa un PNG o WebP válido.`);
    };
    img.src = url;
  };

  const handleSlotPngFileSelected = (file: File | undefined) => {
    const target = pendingSlotRef.current;
    pendingSlotRef.current = null;
    if (!file || !target) return;
    handleUploadPngToSlot(target.internalPath, target.defaultRawPath, file);
  };

  const handleVariantFolderChange = (
    field: keyof VariantGroupAssignments,
    folderPath: string,
    scope: RigLayerViewScope = 'shared'
  ) => {
    if (!bundle) return;
    if (scope === 'shared') {
      const nextVf: VariantGroupAssignments = { ...bundle.rigDefinition.variantFolders };
      if (!folderPath) {
        delete nextVf[field];
      } else {
        nextVf[field] = folderPath;
      }
      applyDefinitionUpdate({
        ...bundle.rigDefinition,
        variantFolders: nextVf,
      });
      return;
    }

    const nextViewFolders: Partial<Record<HeadAngle, VariantGroupAssignments>> = {
      ...(bundle.rigDefinition.viewVariantFolders || {}),
    };
    const nextScoped: VariantGroupAssignments = { ...(nextViewFolders[scope] || {}) };
    if (!folderPath) {
      delete nextScoped[field];
    } else {
      nextScoped[field] = folderPath;
    }
    if (Object.keys(nextScoped).length === 0) {
      delete nextViewFolders[scope];
    } else {
      nextViewFolders[scope] = nextScoped;
    }
    applyDefinitionUpdate({
      ...bundle.rigDefinition,
      viewVariantFolders:
        Object.keys(nextViewFolders).length > 0 ? nextViewFolders : undefined,
    });
  };

  const handleAutoDetectVariants = () => {
    if (!bundle) return;
    const detected = autoDetectVariantFoldersByView(bundle.rawLayers, {
      rawLayers: bundle.rawLayers,
      canvasWidth: bundle.canvasWidth,
    });
    const mergedViewFolders: Partial<Record<HeadAngle, VariantGroupAssignments>> = {
      ...(bundle.rigDefinition.viewVariantFolders || {}),
    };
    for (const [angKey, map] of Object.entries(detected.byView) as Array<
      [HeadAngle, VariantGroupAssignments]
    >) {
      mergedViewFolders[angKey] = {
        ...(mergedViewFolders[angKey] || {}),
        ...map,
      };
    }
    applyDefinitionUpdate({
      ...bundle.rigDefinition,
      variantFolders: {
        ...bundle.rigDefinition.variantFolders,
        ...detected.shared,
      },
      viewVariantFolders: mergedViewFolders,
    });
  };

  const handleAutoComputePivots = () => {
    if (!bundle) return;
    const computed = autoComputePivotsFromNodes(
      bundle.nodes,
      bundle.canvasWidth,
      bundle.canvasHeight
    );
    const nextPivotsByView: NonNullable<RigDefinition['pivotsByView']> = {};
    const pairs: Array<[HeadAngle, string]> = [
      ['fr', 'Frt'],
      ['q3', 'Aren'],
      ['profile', 'Prof'],
      ['back34', 'Back34'],
      ['back0', 'Back0'],
    ];
    for (const [ang, pfx] of pairs) {
      const vp = autoComputePivotsForView(
        bundle.nodes,
        ang,
        pfx,
        bundle.canvasWidth,
        bundle.canvasHeight,
        computed
      );
      if (vp) nextPivotsByView[ang] = vp;
    }
    applyDefinitionUpdate({
      ...bundle.rigDefinition,
      headPivot: computed.headPivot,
      neckPivot: computed.neckPivot,
      bodySquashPivot: computed.bodySquashPivot,
      ...(Object.keys(nextPivotsByView).length > 0
        ? { pivotsByView: nextPivotsByView }
        : { pivotsByView: undefined }),
    });
  };

  const handleAddCustomSlot = () => {
    if (!bundle) return;
    const src = customSourcePath.trim();
    if (!src) return;
    let sourcePaths: string[] = [];
    if (customSourceKind === 'folder') {
      const prefix = `${src}/`;
      sourcePaths = Object.values(bundle.rawLayers)
        .filter((l) => l.path.startsWith(prefix))
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((l) => l.path);
    } else if (bundle.rawLayers[src]) {
      sourcePaths = [src];
    }

    if (sourcePaths.length === 0) return;

    const rawName = customLabel.trim() || src.split('/').pop() || 'Custom Layer';
    const slug = rawName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const id = `custom_${slug || 'slot'}_${Date.now().toString(36).slice(-4)}`;

    const newSlot: CustomRigSlotDef = {
      id,
      label: rawName,
      parentSlotId: customParent,
      axisGroup: customAxis,
      zPosition: customDepth,
      views:
        customViewsMode === 'all'
          ? 'all'
          : customSelectedViews.length > 0
            ? customSelectedViews
            : ['q3'],
      defaultPivot9: customPivot9,
      sourcePaths,
    };

    applyDefinitionUpdate({
      ...bundle.rigDefinition,
      customSlots: [...bundle.rigDefinition.customSlots, newSlot],
    });
    setCustomLabel('');
    setCustomSourcePath('');
  };

  const handleDeleteCustomSlot = (slotId: string) => {
    if (!bundle) return;
    applyDefinitionUpdate({
      ...bundle.rigDefinition,
      customSlots: bundle.rigDefinition.customSlots.filter((s) => s.id !== slotId),
    });
  };

  const handleSave = async () => {
    if (!bundle) return;
    setSavingChar(true);
    setSaveFeedback(null);
    setError(null);
    try {
      const cleanName = characterNameInput.trim() || bundle.rigDefinition.name || 'Personaje';
      const updatedBundle = rebuildBundleWithDefinition(
        bundle,
        bundle.slotMap,
        {
          ...bundle.rigDefinition,
          name: cleanName,
        }
      );
      await onSaveCharacter(cleanName, importMode, updatedBundle);
      setSaveFeedback(`Personaje "${cleanName}" guardado en la biblioteca.`);
      setTimeout(() => setSaveFeedback(null), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el personaje.');
    } finally {
      setSavingChar(false);
    }
  };

  const handleCopyBlueprint = async () => {
    await navigator.clipboard.writeText(buildPsdFolderChecklistText());
    setCopiedTree(true);
    setTimeout(() => setCopiedTree(false), 1800);
  };

  const filterTreeNode = (node: PsdTreeNode): PsdTreeNode | null => {
    const q = treeSearch.trim().toLowerCase();
    const sem = bundle ? getNodeSemantics(node.path, node.type === 'folder') : null;
    const matchesTags =
      treeActiveTags.length === 0 ||
      (sem ? treeActiveTags.every((t) => sem.tags.includes(t)) : true);
    if (node.type === 'layer') {
      if (treeOnlyUnassigned && sem?.isAssigned) return null;
      if (treeOnlyCustom && !customSourcePathSet.has(node.path)) return null;
      if (!matchesTags) return null;
      if (q && !node.path.toLowerCase().includes(q) && !node.name.toLowerCase().includes(q)) {
        return null;
      }
      return node;
    }
    const children = (node.children || [])
      .map(filterTreeNode)
      .filter((c): c is PsdTreeNode => c !== null);
    const isVirtualEmpty =
      virtualFolders.includes(node.path) && (node.children || []).length === 0;
    const selfFolderMatch =
      !treeOnlyUnassigned &&
      !treeOnlyCustom &&
      matchesTags &&
      (!q || node.path.toLowerCase().includes(q)) &&
      (sem?.isCslGroup || sem?.isDepthPairGroup || (sem?.variantAssignments.length ?? 0) > 0);
    if (children.length === 0) {
      if (
        (isVirtualEmpty &&
          !treeOnlyUnassigned &&
          !treeOnlyCustom &&
          treeActiveTags.length === 0 &&
          (!q || node.path.toLowerCase().includes(q))) ||
        (selfFolderMatch && treeActiveTags.length > 0)
      ) {
        return node;
      }
      return null;
    }
    return { ...node, children };
  };

  const visibleTree = useMemo(
    () =>
      tree
        .map(filterTreeNode)
        .filter((n): n is PsdTreeNode => n !== null),
    [tree, treeSearch, treeActiveTags, treeOnlyUnassigned, treeOnlyCustom, nodeSemanticsCache, customSourcePathSet, virtualFolders]
  );

  const clearSelectedNode = () => {
    setSelectedTreeNode(null);
    setCenterTab('summary');
    setRenameDraft(null);
    setReplaceMenuOpen(false);
    setConfirmDelete(null);
    setQuickAssignBaseSlot('');
    setQuickAssignVariantField('');
    setQuickAssignShowAllBase(false);
    setQuickAssignShowAllVariant(false);
    setShowInlineCustomForm(false);
  };

  const selectNodeAndInspect = (node: { type: 'folder' | 'layer'; path: string; name: string }) => {
    setSelectedTreeNode(node);
    setCenterTab('selection');
    setReplaceMenuOpen(false);
    setConfirmDelete(null);
    setQuickAssignBaseSlot('');
    setQuickAssignVariantField('');
    setQuickAssignShowAllBase(false);
    setQuickAssignShowAllVariant(false);
    setShowInlineCustomForm(false);
    setCustomSourceKind(node.type);
    setCustomSourcePath(node.path);
    setCustomLabel(node.name);
    const inferred = inferDefaultCustomParent(node.path);
    setCustomParent(inferred.parent);
    setCustomAxis(inferred.axis);
  };

  const renderTreeNodes = (nodes: PsdTreeNode[], depth = 0) =>
    nodes.map((node) => {
      const isSelected =
        selectedTreeNode?.path === node.path && selectedTreeNode?.type === node.type;
      const sem = bundle ? getNodeSemantics(node.path, node.type === 'folder') : null;
      if (node.type === 'folder') {
        const isOpen =
          expandedFolders[node.path] !== undefined
            ? expandedFolders[node.path]
            : depth < 2 || Boolean(treeSearch) || treeActiveTags.length > 0;
        const isDropTarget = dragOverFolder === node.path;
        const isSharedFolder = sem?.scope === 'shared';
        const hasVariants = (sem?.variantAssignments.length ?? 0) > 0;
        return (
          <div key={node.id}>
            <div
              data-tree-path={node.path}
              draggable={!renameDraft}
              onDragStart={(e) => {
                e.stopPropagation();
                setDraggedTreeNode({ path: node.path, isFolder: true });
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', node.path);
              }}
              onDragEnd={() => {
                setDraggedTreeNode(null);
                setDragOverFolder(null);
              }}
              onDragOver={(e) => {
                if (!draggedTreeNode) return;
                if (
                  draggedTreeNode.isFolder &&
                  (node.path === draggedTreeNode.path ||
                    node.path.startsWith(`${draggedTreeNode.path}/`))
                ) {
                  return;
                }
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverFolder !== node.path) setDragOverFolder(node.path);
              }}
              onDragLeave={(e) => {
                e.stopPropagation();
                if (dragOverFolder === node.path) setDragOverFolder(null);
              }}
              onDrop={(e) => {
                if (!draggedTreeNode) return;
                e.preventDefault();
                e.stopPropagation();
                const src = draggedTreeNode;
                setDraggedTreeNode(null);
                setDragOverFolder(null);
                handleMoveNodeToFolder(src.path, node.path, src.isFolder);
              }}
              onClick={() => {
                selectNodeAndInspect({ type: 'folder', path: node.path, name: node.name });
                setExpandedFolders((prev) => ({ ...prev, [node.path]: !isOpen }));
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                selectNodeAndInspect({ type: 'folder', path: node.path, name: node.name });
                setRenameDraft({ path: node.path, isFolder: true, value: node.path });
              }}
              style={{ paddingLeft: `${depth * 12 + 8}px` }}
              className={`flex items-center gap-1.5 py-1.5 pr-2 text-xs rounded-md cursor-pointer select-none transition-colors ${
                isDropTarget
                  ? 'bg-md-primary/15 ring-1 ring-md-primary text-md-on-surface'
                  : isSelected
                    ? 'bg-md-secondary-container text-md-on-secondary-container'
                    : 'text-md-on-surface hover:bg-md-surface-container'
              }`}
            >
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-md-on-surface-variant shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-md-on-surface-variant shrink-0" />
              )}
              {isOpen ? (
                <FolderOpen
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSharedFolder
                      ? 'text-cyan-600 dark:text-cyan-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
              ) : (
                <Folder
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSharedFolder
                      ? 'text-cyan-600 dark:text-cyan-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
              )}
              <span
                className={`truncate font-medium ${
                  sem?.isRootContainer && isSharedFolder
                    ? 'text-cyan-800 dark:text-cyan-300'
                    : ''
                }`}
              >
                {node.name}
              </span>
              <span className="ml-auto flex items-center gap-1 shrink-0">
                {sem?.isCslGroup && (
                  <span
                    title="Componente con canales Color / Sombra / Línea"
                    className="px-1 py-0.5 rounded bg-amber-500/15 text-[9px] font-mono leading-none text-amber-800 dark:text-amber-300"
                  >
                    C·S·L
                  </span>
                )}
                {sem?.isDepthPairGroup && (
                  <span
                    title="Grupo con planos físicos Under / Over"
                    className="px-1 py-0.5 rounded bg-purple-500/15 text-[9px] font-mono leading-none text-purple-800 dark:text-purple-300"
                  >
                    U/O
                  </span>
                )}
                {hasVariants && (
                  <span
                    title="Carpeta de variantes conectada (ojos, cejas, bocas, brazos o manos)"
                    className="px-1 py-0.5 rounded bg-emerald-500/15 text-[9px] font-mono leading-none text-emerald-800 dark:text-emerald-300"
                  >
                    Var
                  </span>
                )}
                <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
                  {node.children?.length || 0}
                </span>
              </span>
            </div>
            {isOpen && node.children && <div>{renderTreeNodes(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const assigned = sem ? sem.isAssigned : assignedRawPathSet.has(node.path);
      const isCustom = customSourcePathSet.has(node.path);
      const parsedTokens = node.parsedTokens || parseLayerNomenclature(node.path);
      const tokenSummary = formatParsedTokensLabel(parsedTokens);
      const subChannelLabel =
        sem?.isCslSubchannel && sem.cslChannel
          ? sem.cslChannel === 'color'
            ? 'Color'
            : sem.cslChannel === 'shadow'
              ? 'Sombra'
              : 'Línea'
          : null;
      return (
        <div
          key={node.id}
          data-tree-path={node.path}
          draggable={!renameDraft}
          onDragStart={(e) => {
            e.stopPropagation();
            setDraggedTreeNode({ path: node.path, isFolder: false });
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', node.path);
          }}
          onDragEnd={() => {
            setDraggedTreeNode(null);
            setDragOverFolder(null);
          }}
          onClick={() => {
            selectNodeAndInspect({ type: 'layer', path: node.path, name: node.name });
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            selectNodeAndInspect({ type: 'layer', path: node.path, name: node.name });
            setRenameDraft({ path: node.path, isFolder: false, value: node.path });
          }}
          style={{ paddingLeft: `${depth * 12 + 10}px` }}
          className={`flex items-center gap-2 py-1 pr-2 text-xs rounded-md cursor-pointer transition-colors ${
            draggedTreeNode?.path === node.path
              ? 'opacity-45'
              : ''
          } ${
            isSelected
              ? 'bg-md-secondary-container text-md-on-secondary-container'
              : assigned
                ? 'text-md-on-surface hover:bg-md-surface-container'
                : 'text-md-on-surface-variant hover:bg-md-surface-container'
          }`}
        >
          <div className="w-7 h-7 rounded bg-md-surface-lowest border border-md-outline-variant flex items-center justify-center overflow-hidden shrink-0">
            {node.thumbUrl ? (
              <img
                src={node.thumbUrl}
                alt={node.name}
                className="max-w-full max-h-full object-contain"
              />
            ) : (
              <FileImage className="w-3.5 h-3.5 text-md-on-surface-variant" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className={`truncate text-[11px] font-medium ${assigned ? 'text-md-on-surface' : 'text-md-on-surface-variant'}`}>
              {node.name}
            </div>
            <div className="text-[10px] font-mono tabular-nums text-md-on-surface-variant truncate">
              {node.w}×{node.h}px
              {subChannelLabel
                ? ` · canal ${subChannelLabel}`
                : sem?.isOverlayShadow
                  ? ' · sombra indep.'
                  : tokenSummary
                    ? ` · ${tokenSummary}`
                    : ''}
            </div>
          </div>
          {isCustom ? (
            <span
              title="Accesorio Custom"
              className="text-[9px] font-mono text-md-primary shrink-0"
            >
              Custom
            </span>
          ) : sem?.isOverlayShadow ? (
            <span
              title="Sombra superpuesta independiente (no es un canal C·S·L)"
              className="px-1 py-0.5 rounded bg-md-surface-container text-[9px] font-mono leading-none text-md-on-surface-variant shrink-0"
            >
              Sombra
            </span>
          ) : subChannelLabel ? (
            <span
              title={`Subcanal ${subChannelLabel} del componente ${sem?.parentPiece?.label || ''}`}
              className="px-1 py-0.5 rounded bg-amber-500/12 text-[9px] font-mono leading-none text-amber-800 dark:text-amber-300 shrink-0"
            >
              {subChannelLabel[0]}
            </span>
          ) : sem?.isDepthMember && sem.depthRole ? (
            <span
              title={`Plano de profundidad (${sem.depthRole === 'under' ? 'Under' : sem.depthRole === 'over' ? 'Over' : 'Mid'})`}
              className="px-1 py-0.5 rounded bg-purple-500/12 text-[9px] font-mono leading-none text-purple-800 dark:text-purple-300 shrink-0"
            >
              {sem.depthRole === 'under' ? 'U' : sem.depthRole === 'over' ? 'O' : 'M'}
            </span>
          ) : assigned ? (
            <span
              title="Capa asignada y en uso en el rig"
              className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
            />
          ) : (
            <span
              title="En desuso · no detectada ni asignada en el rig"
              aria-label="En desuso"
              className="text-amber-600/85 dark:text-amber-400/85 shrink-0 flex items-center"
            >
              <Unlink className="w-3 h-3" />
            </span>
          )}
        </div>
      );
    });

  if (!bundle) {
    return (
      <div className="max-w-[1280px] mx-auto px-4 lg:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-md-outline-variant pb-4">
          <div>
            <h1 className="text-lg font-semibold text-md-on-surface">
              Importar Personaje (.PSD) · Esquema Oficial
            </h1>
            <p className="text-xs text-md-on-surface-variant mt-0.5">
              El espacio inicia vacío. Importa un PSD estructurado con Base Compartida (<span className="font-mono text-md-on-surface">Shared/</span>), carpetas de vista de cuerpo completo (<span className="font-mono text-md-on-surface">View-Front/</span>, <span className="font-mono text-md-on-surface">View-3Q/</span>, etc.) y tripletes opcionales <span className="font-mono text-md-on-surface">[Color, Shadow, Line]</span>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={downloadOfficialPsdTemplate}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-md-primary/50 bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 text-md-on-secondary-container cursor-pointer whitespace-nowrap transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              Descargar Plantilla .PSD Oficial
            </button>
            <button
              type="button"
              onClick={handleCopyBlueprint}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap transition-colors"
            >
              {copiedTree ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedTree ? 'Plantilla Copiada' : 'Copiar Plantilla de Carpetas'}
            </button>
          </div>
        </div>

        {/* Clean Autodiagnostic Card */}
        <div className="rounded-xl border border-md-outline-variant bg-md-surface-low p-4 flex flex-col md:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-md-secondary-container border border-md-primary/35 flex items-center justify-center text-md-on-secondary-container shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="font-medium text-md-on-surface">Autodiagnóstico y Estándar de Rig 2D</div>
              <div className="text-md-on-surface-variant">Compatible con ag-psd, jerarquía Shared/, vistas View-* y mapeo automático de extremidades y boca.</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded border border-emerald-600/35 dark:border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 font-medium">
              Estructura lista para importar
            </span>
          </div>
        </div>

        {/* Empty State Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`rounded-xl border-2 border-dashed p-8 transition-colors flex flex-col md:flex-row items-center justify-between gap-6 ${
            dragging ? 'border-md-primary bg-md-primary/10' : 'border-md-outline-variant bg-md-surface-low'
          }`}
        >
          <div className="space-y-2 max-w-xl">
            <div className="text-base font-semibold text-md-on-surface">
              Arrastra tu archivo .PSD aquí o selecciónalo desde tu equipo
            </div>
            <p className="text-xs text-md-on-surface-variant leading-relaxed">
              La herramienta detecta automáticamente vistas de cuerpo completo (<span className="font-mono text-md-on-surface">View-Front</span>, <span className="font-mono text-md-on-surface">View-3Q</span>, <span className="font-mono text-md-on-surface">View-Side</span>, <span className="font-mono text-md-on-surface">View-Back-3Q</span>, <span className="font-mono text-md-on-surface">View-Back-0</span>), clasifica por <span className="text-md-on-surface font-medium">Rol · Lado/Perspectiva · Profundidad · Vista</span>, soporta tripletes <span className="font-mono text-md-on-surface">[Color, Shadow, Line]</span> en cualquier carpeta y aplica espejado bidireccional (<span className="font-mono text-md-on-surface">Left ↔ Right</span>) <span className="text-md-on-surface font-medium">solo en Frontal</span> para ojos, cejas, orejas, brazos y manos (incluso si omites el lado en el nombre).
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <label htmlFor="empty-char-name" className="text-xs text-md-on-surface-variant">
                Nombre del personaje:
              </label>
              <input
                id="empty-char-name"
                type="text"
                value={characterNameInput}
                onChange={(e) => setCharacterNameInput(e.target.value)}
                placeholder="Ej. Elena, Kaoru..."
                className="w-52 px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
              />
            </div>
          </div>

          <div className="shrink-0 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                handleFile(file);
              }}
            />
            <button
              type="button"
              disabled={loading}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium rounded-lg bg-md-primary hover:brightness-110 disabled:opacity-50 text-md-on-primary transition-all cursor-pointer whitespace-nowrap"
            >
              <FileUp className="w-4 h-4" />
              {loading ? 'Leyendo archivo PSD…' : 'Cargar archivo .psd'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleStartEmptyPngRig}
              className="flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface transition-colors cursor-pointer whitespace-nowrap"
              title="Abre el árbol vacío y sube tus capas PNG a tamaño de lienzo una por una sin necesitar Photoshop"
            >
              <Upload className="w-4 h-4" />
              Crear desde PNGs
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2.5 p-3 rounded-lg bg-red-500/12 border border-red-600/35 dark:border-red-500/30 text-xs text-red-700 dark:text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Over/Under vs Near/Far Conceptual Guide */}
        <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-3.5 text-xs text-md-on-surface leading-relaxed space-y-1.5">
          <div className="font-semibold text-amber-700 dark:text-amber-300">
            ¿Por qué existen Over/Under y Near/Far por separado?
          </div>
          <p className="text-[11px] text-md-on-surface-variant">
            <span className="font-mono text-md-on-surface">Over/Under</span> define el apilado físico entre piezas del cuerpo (qué va delante o detrás de otra pieza en tu rig, como <span className="font-mono">Shirt-Over/Under</span> o <span className="font-mono">Arm-Over/Under</span> respecto al torso) y nunca se invierte al girar o espejar. En cambio, <span className="font-mono text-md-on-surface">Near/Far</span> define perspectiva respecto a la cámara en vistas 3/4 (<span className="font-mono">Eye-Near/Far</span>, <span className="font-mono">Brow-Near/Far</span>, <span className="font-mono">Ear-Near/Far</span>) y sí cambia cuando el personaje voltea hacia el otro lado.
          </p>
        </div>

        {/* Full Official PSD Structure Guide */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 space-y-4">
            {PSD_BLUEPRINT_TIERS.map((tier) => (
              <div
                key={tier.id}
                className="bg-md-surface-low border border-md-outline-variant rounded-xl p-4 space-y-3"
              >
                <div>
                  <h2 className="text-sm font-semibold text-md-on-surface">{tier.title}</h2>
                  <p className="text-xs text-md-on-surface-variant mt-0.5">{tier.summary}</p>
                </div>
                <div className="divide-y divide-md-outline-variant/70 border border-md-outline-variant rounded-lg bg-md-surface-lowest">
                  {tier.items.map((item) => (
                    <div key={item.path} className="p-2.5 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-medium text-md-primary truncate">
                          {item.path}
                        </span>
                        <span className="text-[10px] font-mono text-md-on-surface-variant shrink-0">
                          {item.tag}
                        </span>
                      </div>
                      <p className="text-[11px] text-md-on-surface">{item.purpose}</p>
                      <p className="text-[11px] text-md-on-surface-variant">{item.economyTip}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 bg-md-surface-low border border-md-outline-variant rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-md-on-surface">
                Árbol Oficial de Referencia (.PSD)
              </span>
              <button
                type="button"
                onClick={handleCopyBlueprint}
                className="text-[11px] text-md-primary hover:underline cursor-pointer"
              >
                {copiedTree ? 'Copiado' : 'Copiar'}
              </button>
            </div>
            <pre className="text-[11px] font-mono text-md-on-surface bg-md-surface-lowest border border-md-outline-variant rounded-lg p-3 overflow-x-auto leading-relaxed whitespace-pre">
              {buildPsdFolderChecklistText()}
            </pre>
          </div>
        </div>
      </div>
    );
  }

  const effectiveReadiness = readiness!;

  return (
    <div className="max-w-[1520px] mx-auto px-4 lg:px-6 py-5 space-y-5">
      {/* Top Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-md-outline-variant pb-4">
        <div>
          <h1 className="text-lg font-semibold text-md-on-surface">
            Montaje del Personaje · .PSD y Capas
          </h1>
          <p className="text-xs text-md-on-surface-variant mt-0.5">
            Clasificación automática por Rol · Lado · Profundidad · Vista, base compartida (<span className="font-mono text-md-on-surface">Shared/</span>) con overrides por ángulo y simetría Frontal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBlueprint((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-md-outline-variant bg-md-surface-low text-md-on-surface hover:bg-md-surface-container transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-md-primary" />
            {showBlueprint ? 'Ocultar Guía .PSD' : 'Guía Oficial .PSD'}
          </button>

          <button
            type="button"
            disabled={savingChar}
            onClick={handleSave}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {savingChar ? 'Guardando…' : 'Guardar Personaje'}
          </button>

          <button
            type="button"
            onClick={onReturnToStudio}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary transition-all cursor-pointer whitespace-nowrap"
          >
            Abrir en Estudio
          </button>
        </div>
      </div>

      {/* Mode Selection + Dropzone Bar */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`rounded-xl border border-dashed p-4 transition-colors flex flex-col xl:flex-row xl:items-center justify-between gap-4 ${
          dragging ? 'border-md-primary bg-md-primary/10' : 'border-md-outline-variant bg-md-surface-low'
        }`}
      >
        <div className="flex flex-wrap items-center gap-4">
          <div className="inline-flex p-1 rounded-lg bg-md-surface-lowest border border-md-outline-variant">
            <button
              type="button"
              onClick={() => setImportMode('new_character')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                importMode === 'new_character'
                  ? 'bg-md-primary text-md-on-primary'
                  : 'text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Añadir como nuevo personaje
            </button>
            <button
              type="button"
              onClick={() => setImportMode('update_current')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                importMode === 'update_current'
                  ? 'bg-md-primary text-md-on-primary'
                  : 'text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Actualizar personaje actual
            </button>
            <InfoTip
              title="Nuevo vs Actualizar personaje"
              text="«Nuevo personaje» crea una ficha independiente desde cero. «Actualizar actual» reemplaza las ilustraciones del PSD manteniendo tus calibraciones de pose, jerarquías y poses guardadas."
              className="px-1"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="char-name-input" className="text-xs text-md-on-surface-variant whitespace-nowrap">
              Nombre:
            </label>
            <input
              id="char-name-input"
              type="text"
              value={characterNameInput}
              onChange={(e) => setCharacterNameInput(e.target.value)}
              placeholder="Ej. Elena, Kaoru..."
              className="w-44 px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
            />
          </div>

          <div className="text-[11px] text-md-on-surface-variant">
            {importMode === 'new_character'
              ? 'Pizarra limpia: solo usará las capas de tu PSD.'
              : `Actualizando rig «${bundle.rigDefinition.name}».`}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right hidden sm:block">
            <div className="text-xs text-md-on-surface font-medium truncate max-w-[200px]">
              {bundle.sourceName}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-md-on-surface-variant">
              {bundle.canvasWidth}×{bundle.canvasHeight}px · {rawPaths.length} capas
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              handleFile(file);
            }}
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 disabled:opacity-50 text-md-on-primary transition-all cursor-pointer whitespace-nowrap"
          >
            <FileUp className="w-4 h-4" />
            {loading ? 'Leyendo PSD…' : 'Cargar .psd'}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 p-3 rounded-lg bg-red-500/12 border border-red-600/35 dark:border-red-500/30 text-xs text-red-700 dark:text-red-200">
          <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {nestedBrowWarnings.length > 0 && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-500/12 border border-amber-600/35 dark:border-amber-500/35 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1 min-w-0">
            <div className="font-medium">
              Aviso de estructura: se detectaron cejas (Brow) dentro de carpetas de Ojos ({nestedBrowWarnings.length})
            </div>
            <div className="text-[11px] opacity-90 flex flex-wrap items-center gap-1.5">
              <span>
                Coloca <span className="font-mono">Brow-Left</span> / <span className="font-mono">Brow-Right</span> fuera de <span className="font-mono">Eyes</span>.
              </span>
              {nestedBrowWarnings.slice(0, 3).map((wp) => (
                <button
                  key={wp}
                  type="button"
                  onClick={() => focusTreePath(wp)}
                  className="px-1.5 py-0.5 rounded bg-amber-600/20 hover:bg-amber-600/30 font-mono text-[10px] underline cursor-pointer truncate max-w-[320px]"
                  title="Ir directamente a esta capa en el árbol"
                >
                  {wp}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {bundle.capabilities.importWarnings && bundle.capabilities.importWarnings.length > 0 && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-500/12 border border-amber-600/35 dark:border-amber-500/35 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1 min-w-0">
            <div className="font-medium">
              Advertencias de importación ({bundle.capabilities.importWarnings.length})
            </div>
            <ul className="space-y-0.5 text-[11px] opacity-90 list-disc pl-4">
              {bundle.capabilities.importWarnings.map((w) => {
                const viewFolder =
                  w.view === 'fr'
                    ? 'View-Front'
                    : w.view === 'q3'
                      ? 'View-3Q'
                      : w.view === 'profile'
                        ? 'View-Side'
                        : w.view === 'back34'
                          ? 'View-Back-3Q'
                          : 'View-Back-0';
                return (
                  <li key={`${w.code}:${w.view}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewAng(w.view);
                        setExpandedSummaryGroups((prev) => ({ ...prev, [w.view]: true }));
                        setCenterTab('summary');
                        const existsFolder = allTreeFolderPaths.includes(viewFolder);
                        if (existsFolder && w.code.includes('misaligned')) {
                          focusTreePath(viewFolder, true);
                        }
                      }}
                      className="text-left hover:underline cursor-pointer"
                      title="Ir a esta vista en Montaje"
                    >
                      <span className="font-medium">{HEAD_ANGLE_LABELS[w.view]}:</span> {w.message}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {saveFeedback && (
        <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-500/12 border border-emerald-600/35 dark:border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{saveFeedback}</span>
        </div>
      )}

      {/* Collapsible PSD Nomenclature & Blueprint Drawer */}
      {showBlueprint && (
        <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-md-outline-variant pb-3">
            <div>
              <h2 className="text-sm font-semibold text-md-on-surface">
                Guía Oficial de Estructura .PSD (Rol + Lado + Profundidad + Vista)
              </h2>
              <p className="text-xs text-md-on-surface-variant mt-0.5">
                Usa <span className="font-mono text-md-on-surface">Shared/</span> para piezas compartidas y <span className="font-mono text-md-on-surface">View-Front / View-3Q / View-Side / View-Back-3Q / View-Back-0</span> solo para lo específico de cada ángulo. Cualquier carpeta admite <span className="font-mono text-md-on-surface">[Color, Shadow, Line]</span>.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={downloadOfficialPsdTemplate}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-md-primary/50 bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 text-md-on-secondary-container cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Descargar .PSD Oficial
              </button>
              <button
                type="button"
                onClick={handleCopyBlueprint}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
              >
                {copiedTree ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedTree ? 'Árbol Copiado' : 'Copiar Árbol'}
              </button>
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant text-[11px] text-md-on-surface-variant leading-relaxed">
            <span className="font-semibold text-amber-700 dark:text-amber-300">Por qué Over/Under vs Near/Far:</span>{' '}
            <span className="font-mono text-md-on-surface">Over/Under</span> describe apilado físico dentro del cuerpo (ej. <span className="font-mono">Shirt-Over/Under</span> sobre el cuello o <span className="font-mono">Arm-Over/Under</span> sobre el torso) y nunca cambia al girar o espejar.{' '}
            <span className="font-mono text-md-on-surface">Near/Far</span> describe perspectiva respecto a la cámara en vistas 3/4 (ej. <span className="font-mono">Eye-Near/Far</span>, <span className="font-mono">Brow-Near/Far</span>, <span className="font-mono">Ear-Near/Far</span>) y sí se intercambia cuando el personaje gira o se voltea horizontalmente.
          </div>
          {bundle.capabilities.refAnchors && bundle.capabilities.refAnchors.length > 0 && (
            <div className="p-2.5 rounded-lg bg-emerald-500/12 border border-emerald-600/35 dark:border-emerald-500/30 text-[11px] text-emerald-800 dark:text-emerald-200">
              <span className="font-semibold">Anclas <span className="font-mono">Ref-</span> activas:</span>{' '}
              {bundle.capabilities.refAnchors
                .map((a) => `${a.rawPath.split('/').pop()} (${a.view}: ${a.dx >= 0 ? '+' : ''}${a.dx}, ${a.dy >= 0 ? '+' : ''}${a.dy}px)`)
                .join(' · ')}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {PSD_BLUEPRINT_TIERS.map((tier) => (
              <div key={tier.id} className="p-3 rounded-lg bg-md-surface-lowest border border-md-outline-variant space-y-2">
                <div className="font-semibold text-md-primary">{tier.title}</div>
                <div className="space-y-1.5">
                  {tier.items.map((item) => {
                    const ok = isBlueprintItemDetected(item, bundle);
                    return (
                      <div key={item.path} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono text-md-on-surface truncate" title={item.path}>
                          {item.tag}
                        </span>
                        <span className={`font-mono shrink-0 ${ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-md-on-surface-variant/60'}`}>
                          {ok ? 'OK' : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <pre className="text-[11px] font-mono text-md-on-surface bg-md-surface-lowest border border-md-outline-variant rounded-lg p-3 overflow-x-auto leading-relaxed whitespace-pre">
            {buildPsdFolderChecklistText()}
          </pre>
        </div>
      )}

      {/* Main 3-Column Visual Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN: Unified PSD Outliner (Files + Rig Roles) */}
        <div className="order-3 lg:order-1 lg:col-span-4 bg-md-surface-low border border-md-outline-variant rounded-xl flex flex-col max-h-[480px] lg:max-h-[820px] relative">
          <div className="p-3 border-b border-md-outline-variant space-y-2">
            {/* Row 1: Title + compact Collapse/Expand/Add toolbar */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-baseline gap-1.5">
                <span className="text-xs font-semibold text-md-on-surface whitespace-nowrap">
                  Capas
                </span>
                <span className="text-[11px] font-mono tabular-nums text-md-on-surface-variant whitespace-nowrap">
                  {rawPaths.length}
                </span>
              </div>

              <div className="flex items-center gap-0.5 shrink-0 relative">
                <button
                  type="button"
                  disabled={treeHistory.past.length === 0}
                  onClick={handleTreeUndo}
                  title="Deshacer último cambio en árbol o asignaciones del rig (Ctrl+Z)"
                  aria-label="Deshacer"
                  className="p-1 rounded-md text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={treeHistory.future.length === 0}
                  onClick={handleTreeRedo}
                  title="Rehacer último cambio deshecho (Ctrl+Shift+Z)"
                  aria-label="Rehacer"
                  className="p-1 rounded-md text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSetAllFoldersExpanded(true)}
                  title="Expandir todas las carpetas del árbol"
                  aria-label="Expandir todas las carpetas"
                  className="p-1 rounded-md text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container cursor-pointer"
                >
                  <UnfoldVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSetAllFoldersExpanded(false)}
                  title="Contraer todas las carpetas del árbol"
                  aria-label="Contraer todas las carpetas"
                  className="p-1 rounded-md text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container cursor-pointer"
                >
                  <FoldVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddMenuOpen((v) => !v);
                    setReplaceMenuOpen(false);
                  }}
                  title="Crear carpeta, subir PNGs, importar capas selectivas de .PSD o limpiar capas en desuso"
                  aria-label="Añadir al árbol"
                  className="ml-0.5 inline-flex items-center gap-0.5 px-1.5 py-1 rounded-md border border-md-outline-variant text-[11px] font-medium text-md-on-surface hover:bg-md-surface-container cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  <span>Añadir</span>
                </button>

                {addMenuOpen && (
                  <div
                    className="absolute right-0 top-full mt-1 z-30 w-56 rounded-lg border border-md-outline-variant bg-md-surface-lowest shadow-lg py-1 text-xs"
                    onMouseLeave={() => setAddMenuOpen(false)}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const base =
                          selectedTreeNode?.type === 'folder' ? `${selectedTreeNode.path}/` : '';
                        setNewFolderDraft(base || 'Shared/');
                        setAddMenuOpen(false);
                      }}
                      title="Crea una carpeta virtual para organizar capas o variantes"
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-md-on-surface hover:bg-md-surface-container cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>Nueva carpeta…</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pendingTreeFolderRef.current =
                          selectedTreeNode?.type === 'folder' ? selectedTreeNode.path : '';
                        setAddMenuOpen(false);
                        treePngInputRef.current?.click();
                      }}
                      title="Importa uno o varios archivos PNG/WebP dentro de la carpeta seleccionada (o en la raíz)"
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-md-on-surface hover:bg-md-surface-container cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-md-primary shrink-0" />
                      <span>Subir PNG / WebP…</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenSelectivePsdPicker({
                          mode: 'import',
                          targetFolder:
                            selectedTreeNode?.type === 'folder' ? selectedTreeNode.path : '',
                        })
                      }
                      title="Abre otro .PSD para elegir solo ciertas carpetas o capas sin reemplazar todo el personaje"
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-md-on-surface hover:bg-md-surface-container cursor-pointer"
                    >
                      <FileUp className="w-3.5 h-3.5 text-md-primary shrink-0" />
                      <span>Importar capas de .PSD…</span>
                    </button>
                    <div className="my-1 border-t border-md-outline-variant" />
                    <label
                      title="Recorta píxeles transparentes sobrantes manteniendo intacta la posición visual (X/Y) en el lienzo"
                      className="flex items-center gap-2 px-3 py-1.5 text-[11px] text-md-on-surface hover:bg-md-surface-container cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={autoTrimOnUpload}
                        onChange={(e) => setAutoTrimOnUpload(e.target.checked)}
                        className="accent-md-primary"
                      />
                      <span>Recortar bordes vacíos al subir</span>
                    </label>
                    {unassignedRawPaths.length > 0 && (
                      <>
                        <div className="my-1 border-t border-md-outline-variant" />
                        <button
                          type="button"
                          onClick={() => {
                            setAddMenuOpen(false);
                            setConfirmDelete({ kind: 'unused', count: unassignedRawPaths.length });
                          }}
                          title="Elimina del proyecto todas las capas no asignadas (puedes deshacer con Ctrl+Z)"
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Limpiar en desuso ({unassignedRawPaths.length})</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Row 2: Search + unused filter */}
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-md-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={treeSearch}
                  onChange={(e) => setTreeSearch(e.target.value)}
                  placeholder="Filtrar carpetas o capas..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setTreeOnlyUnassigned((v) => !v);
                  if (!treeOnlyUnassigned) setTreeOnlyCustom(false);
                }}
                title="Filtra las capas que no están conectadas a ninguna Parte Base, Variante, Ancla o Custom Slot"
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md border text-[11px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  treeOnlyUnassigned
                    ? 'border-amber-600/45 dark:border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    : 'border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface'
                }`}
              >
                <Unlink className="w-3 h-3" />
                <span>Desuso{unassignedRawPaths.length > 0 ? ` (${unassignedRawPaths.length})` : ''}</span>
              </button>
              {bundle.rigDefinition.customSlots.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTreeOnlyCustom((v) => !v);
                    if (!treeOnlyCustom) setTreeOnlyUnassigned(false);
                  }}
                  title="Filtra únicamente las capas vinculadas como accesorios Custom"
                  className={`inline-flex items-center px-2 py-1.5 rounded-md border text-[11px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    treeOnlyCustom
                      ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                      : 'border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface'
                  }`}
                >
                  Custom ({bundle.rigDefinition.customSlots.length})
                </button>
              )}
            </div>

            <LayerLegendStrip
              variant="psd"
              activeTags={[
                ...treeActiveTags,
                ...(treeOnlyUnassigned ? (['unused'] as MontageFilterTag[]) : []),
              ]}
              onToggleTag={handleToggleTreeTag}
              className="pt-1 border-t border-md-outline-variant/60"
            />
          </div>

          {/* Inline New Folder Creator */}
          {newFolderDraft !== null && (
            <div className="px-2.5 py-2 border-b border-md-outline-variant bg-md-surface-lowest flex items-center gap-1">
              <FolderPlus className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <input
                type="text"
                autoFocus
                value={newFolderDraft}
                onChange={(e) => setNewFolderDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateFolder(newFolderDraft);
                  else if (e.key === 'Escape') setNewFolderDraft(null);
                }}
                placeholder="Shared/Mi-Carpeta"
                className="flex-1 min-w-0 px-2 py-1 text-[10px] font-mono bg-md-surface-low border border-md-primary rounded text-md-on-surface focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleCreateFolder(newFolderDraft)}
                className="px-2 py-1 text-[10px] rounded bg-md-primary text-md-on-primary cursor-pointer shrink-0"
              >
                Crear
              </button>
              <button
                type="button"
                onClick={() => setNewFolderDraft(null)}
                aria-label="Cancelar"
                className="p-1 text-md-on-surface-variant hover:text-md-on-surface cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Inline Delete Confirmation (no window.confirm) */}
          {confirmDelete && (
            <div className="px-2.5 py-2 border-b border-rose-500/35 bg-rose-500/10 flex items-center justify-between gap-2 text-[10px]">
              <span className="text-rose-800 dark:text-rose-300 truncate">
                {confirmDelete.kind === 'unused'
                  ? `¿Borrar ${confirmDelete.count} capas en desuso?`
                  : `¿Borrar ${confirmDelete.isFolder ? 'carpeta' : 'capa'} «${confirmDelete.name}»?`}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    confirmDelete.kind === 'unused'
                      ? handleConfirmCleanUnused()
                      : handleConfirmDeleteNode({
                          path: confirmDelete.path,
                          isFolder: confirmDelete.isFolder,
                        })
                  }
                  className="px-2 py-0.5 rounded bg-rose-600 text-white hover:bg-rose-500 cursor-pointer font-medium"
                >
                  Borrar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="px-1.5 py-0.5 rounded border border-md-outline-variant text-md-on-surface hover:bg-md-surface-container cursor-pointer"
                >
                  No
                </button>
              </div>
            </div>
          )}

          {renameCount > 0 && (
            <div className="px-2.5 py-1.5 border-b border-md-outline-variant bg-md-surface-lowest">
              <button
                type="button"
                onClick={() => downloadNormalizedPsd(bundle)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded border border-md-primary/50 bg-md-secondary-container text-md-on-secondary-container text-[10px] font-medium hover:brightness-95 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                Descargar .PSD actualizado ({renameCount} cambio{renameCount === 1 ? '' : 's'})
              </button>
            </div>
          )}

          {psdStandardNotice && (
            <div className="px-2.5 py-1.5 border-b border-emerald-600/30 bg-emerald-500/10 text-[10px] text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
              <span className="truncate">{psdStandardNotice}</span>
              <button
                type="button"
                onClick={() => setPsdStandardNotice(null)}
                className="text-[10px] underline shrink-0 cursor-pointer"
              >
                OK
              </button>
            </div>
          )}

          <div
            onDragOver={(e) => {
              if (!draggedTreeNode) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dragOverFolder !== '') setDragOverFolder('');
            }}
            onDragLeave={() => {
              if (dragOverFolder === '') setDragOverFolder(null);
            }}
            onDrop={(e) => {
              if (!draggedTreeNode) return;
              e.preventDefault();
              const src = draggedTreeNode;
              setDraggedTreeNode(null);
              setDragOverFolder(null);
              handleMoveNodeToFolder(src.path, '', src.isFolder);
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget && selectedTreeNode) {
                clearSelectedNode();
              }
            }}
            className={`p-2 overflow-y-auto studio-scroll flex-1 space-y-0.5 transition-colors ${
              dragOverFolder === '' ? 'bg-md-primary/5 ring-1 ring-inset ring-dashed ring-md-primary/60' : ''
            }`}
          >
            {visibleTree.length > 0 ? (
              renderTreeNodes(visibleTree)
            ) : (
              <div className="py-8 text-center text-xs text-md-on-surface-variant">
                No hay capas que coincidan con el filtro.
              </div>
            )}
          </div>

          {/* Hidden file inputs for tree actions */}
          <input
            ref={treePngInputRef}
            type="file"
            accept="image/png,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleUploadTreePngs(e.target.files, pendingTreeFolderRef.current);
              e.target.value = '';
            }}
          />
          <input
            ref={treeReplacePngInputRef}
            type="file"
            accept="image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              void handleReplaceLayerFromPng(pendingReplaceLayerRef.current, e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <input
            ref={treePsdInputRef}
            type="file"
            accept=".psd"
            className="hidden"
            onChange={(e) => {
              void handleSelectivePsdFileSelected(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>

        {/* CENTER COLUMN: Unified Contextual Inspector (Selección | Resumen) */}
        <div className="order-2 lg:order-2 lg:col-span-4 space-y-4">
          <input
            ref={slotPngInputRef}
            type="file"
            accept="image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              handleSlotPngFileSelected(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl overflow-hidden flex flex-col max-h-[820px]">
            {/* Contextual Inspector Header: shows "Selección" ONLY when a layer/folder is active */}
            {selectedTreeNode ? (
              <div className="grid grid-cols-2 border-b border-md-outline-variant bg-md-surface-lowest shrink-0">
                <button
                  type="button"
                  onClick={() => setCenterTab('selection')}
                  title={`Inspeccionando: ${selectedTreeNode.path}`}
                  className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer truncate ${
                    centerTab === 'selection'
                      ? 'border-md-primary text-md-on-surface bg-md-surface-low'
                      : 'border-transparent text-md-on-surface-variant hover:text-md-on-surface'
                  }`}
                >
                  Selección · {selectedTreeNode.name}
                </button>
                <button
                  type="button"
                  onClick={() => setCenterTab('summary')}
                  title="Ver estado general, vistas opcionales y partes del rig"
                  className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer truncate ${
                    centerTab === 'summary'
                      ? 'border-md-primary text-md-on-surface bg-md-surface-low'
                      : 'border-transparent text-md-on-surface-variant hover:text-md-on-surface'
                  }`}
                >
                  Resumen del rig
                </button>
              </div>
            ) : (
              <div className="px-3.5 py-2.5 border-b border-md-outline-variant bg-md-surface-lowest shrink-0 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-md-on-surface">
                  Resumen del rig
                </span>
                <span className="text-[10px] text-md-on-surface-variant truncate">
                  Selecciona una capa o carpeta para editarla
                </span>
              </div>
            )}

            <div className="p-3 overflow-y-auto studio-scroll flex-1 space-y-3">
              {/* MODE A: CONTEXTUAL NODE INSPECTOR (active only when a node is selected) */}
              {selectedTreeNode && centerTab === 'selection' && (() => {
                  const isFolder = selectedTreeNode.type === 'folder';
                  const nodePath = selectedTreeNode.path;
                  const sem = getNodeSemantics(nodePath, isFolder);
                  const layerMeta = !isFolder ? bundle.rawLayers[nodePath] : undefined;
                  const thumb = !isFolder ? thumbnails[nodePath] : undefined;
                  const parsed = !isFolder ? parseLayerNomenclature(nodePath) : null;
                  const tokenSummary = parsed ? formatParsedTokensLabel(parsed) : '';
                  const pathCheck = evaluateStrictOfficialPath(nodePath, isFolder);

                  const mappedBaseSlots = canonicalSlots.filter(
                    (s) => bundle.slotMap[s.internalPath] === nodePath
                  );
                  const assignableFolderSlot = isFolder
                    ? findFolderAssignableBaseSlot(nodePath, canonicalSlots)
                    : null;
                  const mappedVariantAssignments = sem.variantAssignments;
                  const ancestorVariantAssignments = sem.ancestorVariantAssignments;
                  const linkedCustomSlots = sem.customSlots;
                  const folderLayerCount = isFolder
                    ? Object.keys(bundle.rawLayers).filter((k) => k.startsWith(`${nodePath}/`)).length
                    : 0;
                  const isUnusedLayer = !isFolder && !sem.isAssigned;
                  const cslEntries = isFolder && sem.isCslGroup
                    ? ([
                        ['Color', sem.cslChannels.color],
                        ['Shadow', sem.cslChannels.shadow],
                        ['Line', sem.cslChannels.line],
                      ] as Array<[string, string | undefined]>).filter(
                        (e): e is [string, string] => Boolean(e[1])
                      )
                    : [];
                  const depthEntries = isFolder && sem.isDepthPairGroup
                    ? ([
                        ['Under', sem.depthMembers.under],
                        ['Mid', sem.depthMembers.mid],
                        ['Over', sem.depthMembers.over],
                      ] as Array<[string, string | undefined]>).filter(
                        (e): e is [string, string] => Boolean(e[1])
                      )
                    : [];

                  const pieceBadge = sem.isCslGroup
                    ? { label: 'C·S·L', cls: 'border-amber-600/35 bg-amber-500/12 text-amber-800 dark:text-amber-300' }
                    : sem.isDepthPairGroup
                      ? { label: 'U/O', cls: 'border-purple-600/35 bg-purple-500/12 text-purple-800 dark:text-purple-300' }
                      : sem.variantAssignments.length > 0
                        ? { label: 'Var', cls: 'border-emerald-600/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300' }
                        : sem.isOverlayShadow
                          ? { label: 'Sombra', cls: 'border-md-outline-variant bg-md-surface-container text-md-on-surface' }
                          : null;

                  return (
                    <div className="space-y-3">
                      {/* Node Header */}
                      <div className="flex items-start gap-2.5">
                        <div className="w-11 h-11 rounded-lg bg-md-surface-lowest border border-md-outline-variant flex items-center justify-center overflow-hidden shrink-0">
                          {isFolder ? (
                            <Folder className={`w-5 h-5 ${sem.scope === 'shared' ? 'text-cyan-600 dark:text-cyan-400' : 'text-amber-600 dark:text-amber-400'}`} />
                          ) : thumb ? (
                            <img
                              src={thumb}
                              alt={selectedTreeNode.name}
                              className="max-w-full max-h-full object-contain"
                            />
                          ) : (
                            <FileImage className="w-5 h-5 text-md-on-surface-variant" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span className="text-xs font-semibold text-md-on-surface truncate">
                              {selectedTreeNode.name}
                            </span>
                            <span className={`px-1 py-0.5 rounded border text-[9px] font-mono leading-none shrink-0 ${
                              sem.scope === 'shared'
                                ? 'border-cyan-600/35 bg-cyan-500/12 text-cyan-800 dark:text-cyan-300'
                                : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant'
                            }`}>
                              {VIEW_LABELS[sem.scope]}
                            </span>
                            {pieceBadge && (
                              <span className={`px-1 py-0.5 rounded border text-[9px] font-mono leading-none shrink-0 ${pieceBadge.cls}`}>
                                {pieceBadge.label}
                              </span>
                            )}
                            {isUnusedLayer && (
                              <span
                                className="inline-flex items-center gap-0.5 text-[10px] text-amber-700 dark:text-amber-300 shrink-0"
                                title="Esta capa no está asignada en el rig"
                              >
                                <Unlink className="w-2.5 h-2.5" />
                                En desuso
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={clearSelectedNode}
                              title="Deseleccionar (Esc)"
                              aria-label="Deseleccionar"
                              className="ml-auto p-1 rounded border border-transparent hover:border-md-outline-variant hover:bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div
                            className="text-[10px] font-mono text-md-on-surface-variant break-all leading-snug"
                            title={nodePath}
                          >
                            {nodePath}
                          </div>
                          <div className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
                            {isFolder
                              ? `${folderLayerCount} capa${folderLayerCount === 1 ? '' : 's'} dentro`
                              : `${layerMeta?.w ?? 0}×${layerMeta?.h ?? 0}px${layerMeta ? ` · pos (${layerMeta.x}, ${layerMeta.y})` : ''}${tokenSummary ? ` · ${tokenSummary}` : ''}`}
                          </div>
                        </div>
                      </div>

                      {/* Parent Component Banner (when viewing a subchannel / depth member / variant child) */}
                      {sem.parentPiece && (
                        <div className="p-2 rounded-lg border border-md-outline-variant bg-md-surface-lowest flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-md-on-surface truncate">
                              Parte de: {sem.parentPiece.label}
                              {sem.isCslSubchannel && sem.cslChannel ? ` (${sem.cslChannel})` : ''}
                              {sem.isDepthMember && sem.depthRole ? ` (${sem.depthRole})` : ''}
                            </div>
                            <div className="text-[10px] text-md-on-surface-variant truncate">
                              {sem.parentPiece.kind === 'csl'
                                ? 'Componente C·S·L (Color / Sombra / Línea)'
                                : sem.parentPiece.kind === 'uo'
                                  ? 'Pieza por profundidad (Under / Mid / Over)'
                                  : 'Carpeta de variantes intercambiables'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => focusTreePath(sem.parentPiece!.folderPath, true)}
                            className="px-2 py-1 text-[10px] rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-primary cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            {sem.parentPiece.kind === 'variant' ? 'Ver carpeta' : 'Ver componente'}
                          </button>
                        </div>
                      )}

                      {/* Standalone Overlay Shadow clarification */}
                      {sem.isOverlayShadow && (
                        <div className="p-2 rounded-lg border border-md-outline-variant bg-md-surface-lowest text-[10px] text-md-on-surface-variant leading-relaxed">
                          <span className="font-medium text-md-on-surface">Sombra superpuesta independiente:</span>{' '}
                          se controla como reacción o capa propia, separada de los canales internos <span className="font-mono">Color / Shadow / Line</span> de una pieza.
                        </div>
                      )}

                      {/* Component Subchannels / Depth Members quick jump */}
                      {cslEntries.length > 0 && (
                        <div className="p-2 rounded-lg border border-amber-600/30 bg-amber-500/8 space-y-1.5">
                          <div className="text-[10px] font-medium text-amber-900 dark:text-amber-200">
                            Canales C·S·L de este componente (se asigna como una sola pieza)
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {cslEntries.map(([lbl, chPath]) => (
                              <button
                                key={chPath}
                                type="button"
                                onClick={() => focusTreePath(chPath, false)}
                                className="px-2 py-0.5 text-[10px] font-mono rounded border border-amber-600/35 bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {depthEntries.length > 0 && (
                        <div className="p-2 rounded-lg border border-purple-600/30 bg-purple-500/8 space-y-1.5">
                          <div className="text-[10px] font-medium text-purple-900 dark:text-purple-200">
                            Capas de profundidad (Under / Mid / Over)
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {depthEntries.map(([lbl, chPath]) => (
                              <button
                                key={chPath}
                                type="button"
                                onClick={() => focusTreePath(chPath, false)}
                                className="px-2 py-0.5 text-[10px] font-mono rounded border border-purple-600/35 bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* File / Folder Action Bar */}
                      <div className="flex flex-wrap items-center gap-1 pb-2.5 border-b border-md-outline-variant relative">
                        <button
                          type="button"
                          onClick={() =>
                            setRenameDraft({
                              path: nodePath,
                              isFolder,
                              value: nodePath,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                          title="Renombrar o mover (doble clic en la fila del árbol)"
                        >
                          <Pencil className="w-3 h-3" />
                          Renombrar
                        </button>

                        {isFolder ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setNewFolderDraft(`${nodePath}/`)}
                              title="Crea una nueva subcarpeta dentro de esta carpeta"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                            >
                              <FolderPlus className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                              Subcarpeta
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                pendingTreeFolderRef.current = nodePath;
                                treePngInputRef.current?.click();
                              }}
                              title="Sube archivos PNG o WebP dentro de esta carpeta"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                            >
                              <Upload className="w-3 h-3 text-md-primary" />
                              Subir PNG
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenSelectivePsdPicker({
                                  mode: 'import',
                                  targetFolder: nodePath,
                                })
                              }
                              title="Importa una carpeta o capas desde otro archivo .PSD dentro de esta carpeta"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                            >
                              <FileUp className="w-3 h-3 text-md-primary" />
                              De .PSD
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleTrimSelectedLayer(nodePath)}
                              title="Recorta bordes transparentes sobrantes manteniendo su posición visual (X/Y) en el lienzo"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                            >
                              <Crop className="w-3 h-3" />
                              Recortar
                            </button>
                            <div className="relative">
                              <button
                                type="button"
                                onClick={() => setReplaceMenuOpen((v) => !v)}
                                title="Reemplaza la imagen de esta capa desde PNG o desde otro .PSD conservando sus asignaciones y calibración"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3 text-md-primary" />
                                Reemplazar
                              </button>
                              {replaceMenuOpen && (
                                <div
                                  className="absolute left-0 top-full mt-1 z-30 w-48 rounded-lg border border-md-outline-variant bg-md-surface-lowest shadow-lg py-1 text-xs"
                                  onMouseLeave={() => setReplaceMenuOpen(false)}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      pendingReplaceLayerRef.current = nodePath;
                                      setReplaceMenuOpen(false);
                                      treeReplacePngInputRef.current?.click();
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-md-on-surface hover:bg-md-surface-container cursor-pointer"
                                  >
                                    <FileImage className="w-3.5 h-3.5 text-md-primary shrink-0" />
                                    <span>Desde PNG / WebP…</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOpenSelectivePsdPicker({
                                        mode: 'replace',
                                        replacePath: nodePath,
                                      })
                                    }
                                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-md-on-surface hover:bg-md-surface-container cursor-pointer"
                                  >
                                    <FileUp className="w-3.5 h-3.5 text-md-primary shrink-0" />
                                    <span>Desde capa de .PSD…</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDuplicateNode(nodePath, isFolder)}
                          title={isFolder ? 'Duplicar esta carpeta y sus capas' : 'Duplicar esta capa en el árbol'}
                          className="p-1.5 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'node',
                              path: nodePath,
                              name: selectedTreeNode.name,
                              isFolder,
                            })
                          }
                          title={isFolder ? 'Eliminar carpeta y sus capas del proyecto (con confirmación; Ctrl+Z para deshacer)' : 'Eliminar capa del proyecto (con confirmación; Ctrl+Z para deshacer)'}
                          className="p-1.5 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-rose-500/10 text-md-on-surface-variant hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Inline Rename Input */}
                      {renameDraft && renameDraft.path === nodePath && (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft.value}
                            onChange={(e) => setRenameDraft({ ...renameDraft, value: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleApplyNodeRename(renameDraft.path, renameDraft.value, renameDraft.isFolder);
                              } else if (e.key === 'Escape') {
                                setRenameDraft(null);
                              }
                            }}
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] font-mono bg-md-surface-lowest border border-md-primary rounded text-md-on-surface focus:outline-none"
                            placeholder="Shared/... o View-Front/..."
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleApplyNodeRename(renameDraft.path, renameDraft.value, renameDraft.isFolder)
                            }
                            className="px-2.5 py-1.5 text-[11px] rounded bg-md-primary text-md-on-primary cursor-pointer shrink-0"
                          >
                            OK
                          </button>
                        </div>
                      )}

                      {/* Official Path Suggestion */}
                      {!renameDraft && !pathCheck.ok && (
                        <div className="p-2 rounded-lg border border-amber-600/35 bg-amber-500/10 space-y-1">
                          <div className="text-[11px] text-amber-800 dark:text-amber-300">
                            {pathCheck.issue}
                          </div>
                          {pathCheck.suggestedPath && (
                            <button
                              type="button"
                              onClick={() =>
                                handleApplyNodeRename(nodePath, pathCheck.suggestedPath!, isFolder)
                              }
                              title="Renombra automáticamente esta ruta para cumplir la convención oficial del .PSD"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-600/20 hover:bg-amber-600/30 text-[10px] font-mono text-amber-900 dark:text-amber-200 cursor-pointer"
                            >
                              Corregir a: {pathCheck.suggestedPath}
                            </button>
                          )}
                        </div>
                      )}

                      {/* UNIFIED RIG ROLE SECTION */}
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-md-on-surface-variant">
                            Uso en el rig
                          </span>
                          <InfoTip
                            title="Tipo y ámbito"
                            text="Cada nodo se clasifica por Tipo (Pieza del rig, Carpeta de Variantes o Accesorio Custom) y Ámbito (Shared si se reutiliza entre vistas, o exclusivo de una vista). «Quitar» solo desvincula sin borrar archivos del .PSD."
                          />
                        </div>

                        {/* Active Rig Piece Assignments (Layer or Component Folder) */}
                        {mappedBaseSlots.length > 0 && (
                          <div className="space-y-1.5">
                            {mappedBaseSlots.map((slot) => (
                              <div
                                key={slot.internalPath}
                                className="p-2 rounded-lg bg-md-surface-lowest border border-emerald-600/30 dark:border-emerald-500/30 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-md-on-surface truncate">
                                      {slot.label}
                                    </div>
                                    <div className="text-[10px] font-mono text-md-on-surface-variant truncate">
                                      Pieza del rig · {slot.internalPath}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleRemapChange(slot.internalPath, '')}
                                    title="Desvincula esta pieza del slot sin borrar el archivo del árbol (Ctrl+Z para deshacer)"
                                    className="px-1.5 py-0.5 text-[10px] rounded border border-md-outline-variant text-md-on-surface-variant hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                                  >
                                    Quitar
                                  </button>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {findMirrorPairSlot(slot.internalPath) && (
                                    <button
                                      type="button"
                                      onClick={() => handleMirrorSlotToPair(slot.internalPath, nodePath)}
                                      title="Asigna esta misma pieza al slot simétrico del lado opuesto (Left ↔ Right)"
                                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                                    >
                                      <FlipHorizontal2 className="w-2.5 h-2.5" />
                                      Espejar al lado opuesto
                                    </button>
                                  )}
                                  {(() => {
                                    const sharedTarget = findSharedTargetSlot(slot.internalPath);
                                    if (!sharedTarget || bundle.slotMap[sharedTarget] === nodePath) {
                                      return null;
                                    }
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => handleShareSlotAcrossViews(slot.internalPath, nodePath)}
                                        title="Conecta esta pieza al ámbito Shared para reutilizarla en todas las vistas"
                                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                                      >
                                        <Share2 className="w-2.5 h-2.5" />
                                        Compartir en Shared
                                      </button>
                                    );
                                  })()}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Direct Component Folder -> Rig Slot Assignment */}
                        {isFolder &&
                          assignableFolderSlot &&
                          !mappedBaseSlots.some((s) => s.internalPath === assignableFolderSlot.internalPath) && (
                            <div className="p-2.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[11px] font-medium text-md-on-surface truncate">
                                  {assignableFolderSlot.label}
                                </div>
                                <div className="text-[10px] text-md-on-surface-variant truncate">
                                  Asignar carpeta completa{sem.isCslGroup ? ' (incluye C·S·L)' : ''}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  handleRemapChange(assignableFolderSlot.internalPath, nodePath);
                                  setPsdStandardNotice(`Carpeta "${selectedTreeNode.name}" asignada como pieza completa.`);
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium rounded bg-md-primary text-md-on-primary cursor-pointer shrink-0"
                              >
                                Asignar pieza
                              </button>
                            </div>
                          )}

                        {/* Active Variant Cards + Live Thumbnails (Folder, Shared + Per-View) */}
                        {mappedVariantAssignments.length > 0 && (
                          <div className="space-y-2">
                            {mappedVariantAssignments.map((assignment) => {
                              const card = VARIANT_CARDS.find((c) => c.field === assignment.field);
                              if (!card) return null;
                              const mouthItems =
                                card.kind === 'mouth'
                                  ? scanMouthFolder(bundle.rawLayers, nodePath)
                                  : [];
                              const eyeItems =
                                card.kind === 'eye'
                                  ? scanEyeFolder(bundle.rawLayers, nodePath)
                                  : [];
                              const simpleItems =
                                card.kind === 'simple'
                                  ? scanSimpleFolder(bundle.rawLayers, nodePath)
                                  : [];
                              const count =
                                card.kind === 'mouth'
                                  ? mouthItems.length
                                  : card.kind === 'eye'
                                    ? eyeItems.length
                                    : simpleItems.length;
                              return (
                                <div
                                  key={`${assignment.scope}:${card.field}`}
                                  className="p-2.5 rounded-lg bg-md-surface-lowest border border-emerald-600/30 dark:border-emerald-500/30 space-y-2"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="text-xs font-medium text-md-on-surface">
                                        {card.title}
                                      </div>
                                      <div className="text-[10px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                                        {VIEW_LABELS[assignment.scope]} · {count} variante{count === 1 ? '' : 's'} detectada{count === 1 ? '' : 's'}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleVariantFolderChange(card.field, '', assignment.scope)}
                                      title="Desvincula esta carpeta de la categoría de variantes sin borrar la carpeta ni sus imágenes"
                                      className="px-1.5 py-0.5 text-[10px] rounded border border-md-outline-variant text-md-on-surface-variant hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                                    >
                                      Quitar
                                    </button>
                                  </div>
                                  {count > 0 && (
                                    <div className="flex gap-1.5 overflow-x-auto pb-1 studio-scroll">
                                      {card.kind === 'mouth' &&
                                        mouthItems.slice(0, 24).map((item) => (
                                          <div
                                            key={item.rawPath}
                                            className="w-14 shrink-0 rounded bg-md-surface-low border border-md-outline-variant p-1 flex flex-col items-center gap-0.5"
                                            title={item.label}
                                          >
                                            <div className="w-10 h-8 flex items-center justify-center overflow-hidden">
                                              {thumbnails[item.rawPath] ? (
                                                <img
                                                  src={thumbnails[item.rawPath]}
                                                  alt={item.label}
                                                  className="max-w-full max-h-full object-contain"
                                                />
                                              ) : null}
                                            </div>
                                            <span className="text-[9px] text-md-on-surface truncate w-full text-center font-mono">
                                              {item.label}
                                            </span>
                                          </div>
                                        ))}
                                      {card.kind === 'eye' &&
                                        eyeItems.map((item) => (
                                          <div
                                            key={item.stateName}
                                            className="w-16 shrink-0 rounded bg-md-surface-low border border-md-outline-variant p-1 flex flex-col items-center gap-0.5"
                                            title={item.stateName}
                                          >
                                            <div className="w-12 h-8 flex items-center justify-center overflow-hidden">
                                              {thumbnails[item.previewPath] ? (
                                                <img
                                                  src={thumbnails[item.previewPath]}
                                                  alt={item.stateName}
                                                  className="max-w-full max-h-full object-contain"
                                                />
                                              ) : null}
                                            </div>
                                            <span className="text-[9px] text-md-on-surface truncate w-full text-center">
                                              {item.stateName}
                                            </span>
                                            <span className="text-[8px] font-mono text-md-on-surface-variant">
                                              {item.isClosed
                                                ? 'Cerrado'
                                                : item.flatPath
                                                  ? '1 capa'
                                                  : `S/L/P (${item.pupilPaths.length})`}
                                            </span>
                                          </div>
                                        ))}
                                      {card.kind === 'simple' &&
                                        simpleItems.slice(0, 20).map((item) => (
                                          <div
                                            key={item.rawPath}
                                            className="w-14 shrink-0 rounded bg-md-surface-low border border-md-outline-variant p-1 flex flex-col items-center gap-0.5"
                                            title={item.label}
                                          >
                                            <div className="w-10 h-8 flex items-center justify-center overflow-hidden">
                                              {thumbnails[item.rawPath] ? (
                                                <img
                                                  src={thumbnails[item.rawPath]}
                                                  alt={item.label}
                                                  className="max-w-full max-h-full object-contain"
                                                />
                                              ) : null}
                                            </div>
                                            <span className="text-[9px] text-md-on-surface truncate w-full text-center">
                                              {item.label}
                                            </span>
                                          </div>
                                        ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Nested Layer / Subfolder inside an active Variant Folder */}
                        {ancestorVariantAssignments.length > 0 && !sem.parentPiece && (
                          <div className="space-y-1.5">
                            {ancestorVariantAssignments.map((ancestor) => {
                              const card = VARIANT_CARDS.find((c) => c.field === ancestor.field);
                              if (!card) return null;
                              return (
                                <div
                                  key={`${ancestor.scope}:${ancestor.field}:${ancestor.folderPath}`}
                                  className="p-2 rounded-lg bg-md-surface-lowest border border-emerald-600/30 dark:border-emerald-500/30 flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-md-on-surface truncate">
                                      Variante · {card.title.split(' (')[0]}
                                    </div>
                                    <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 truncate">
                                      {VIEW_LABELS[ancestor.scope]} · {ancestor.folderPath}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => focusTreePath(ancestor.folderPath, true)}
                                    className="px-2 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface cursor-pointer shrink-0 whitespace-nowrap"
                                  >
                                    Ver carpeta
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Active Custom Slots linked to this node */}
                        {linkedCustomSlots.length > 0 && (
                          <div className="space-y-1.5">
                            {linkedCustomSlots.map((cs) => (
                              <div
                                key={cs.id}
                                className="p-2 rounded-lg bg-md-surface-lowest border border-md-primary/40 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-md-on-surface truncate">
                                    Custom: {cs.label}
                                  </div>
                                  <div className="text-[10px] text-md-on-surface-variant truncate">
                                    Padre: <span className="font-mono">{cs.parentSlotId}</span> · {cs.zPosition} ·{' '}
                                    {cs.views === 'all' ? 'Todas' : cs.views.join(', ')}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCustomSlot(cs.id)}
                                  title="Eliminar accesorio Custom"
                                  className="p-1 rounded border border-md-outline-variant text-md-on-surface-variant hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Quick Assign: Layer -> Contextual Rig Slot (tucked behind <details> for C·S·L subchannels) */}
                        {!isFolder && (() => {
                          const contextual = getContextualBaseSlotGroups(
                            nodePath,
                            canonicalSlots,
                            bundle.slotMap,
                            quickAssignShowAllBase
                          );
                          const pickerBody = (
                            <div className="p-2.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-md-on-surface truncate">
                                  <span>Asignar a pieza del rig</span>
                                  <InfoTip
                                    title="Asignación contextual"
                                    text="Solo muestra slots compatibles con la carpeta o nombre de esta capa. «○» indica vacío y «●» ya tiene una capa (la reemplazará si asignas esta)."
                                  />
                                </span>
                                {(contextual.isFiltered || quickAssignShowAllBase) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setQuickAssignShowAllBase((v) => !v);
                                      setQuickAssignBaseSlot('');
                                    }}
                                    className="text-[10px] text-md-primary hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                                  >
                                    {quickAssignShowAllBase
                                      ? 'Solo contexto'
                                      : `Ver todas (${contextual.totalCount})`}
                                  </button>
                                )}
                              </div>
                              <div className="text-[10px] text-md-on-surface-variant truncate">
                                Contexto: <span className="text-md-on-surface font-medium">{contextual.contextLabel}</span>
                                {!quickAssignShowAllBase && contextual.hiddenCount > 0 && (
                                  <span> · {contextual.shownCount} de {contextual.totalCount}</span>
                                )}
                              </div>
                              {contextual.contextHint && contextual.groups.length === 0 ? (
                                <p className="text-[10px] text-md-on-surface-variant leading-relaxed bg-md-surface-low border border-md-outline-variant/60 rounded px-2 py-1.5">
                                  {contextual.contextHint}
                                </p>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <select
                                    value={quickAssignBaseSlot}
                                    onChange={(e) => setQuickAssignBaseSlot(e.target.value)}
                                    className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                                  >
                                    <option value="">-- Elegir pieza --</option>
                                    {contextual.groups.map((grp) => (
                                      <optgroup
                                        key={grp.id}
                                        label={`${grp.label} (${grp.emptyCount} vacío${grp.emptyCount === 1 ? '' : 's'})`}
                                      >
                                        {grp.items.map((item) => (
                                          <option key={item.slot.internalPath} value={item.slot.internalPath}>
                                            {item.isEmpty ? '○ ' : '● '}
                                            {item.shortLabel}
                                          </option>
                                        ))}
                                      </optgroup>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={!quickAssignBaseSlot}
                                    onClick={() => {
                                      if (!quickAssignBaseSlot) return;
                                      handleRemapChange(quickAssignBaseSlot, nodePath);
                                      setPsdStandardNotice(`"${selectedTreeNode.name}" asignada a ${quickAssignBaseSlot}.`);
                                      setQuickAssignBaseSlot('');
                                    }}
                                    className="px-2.5 py-1 text-[11px] font-medium rounded bg-md-primary disabled:opacity-35 text-md-on-primary cursor-pointer shrink-0"
                                  >
                                    Asignar
                                  </button>
                                </div>
                              )}
                            </div>
                          );

                          if (sem.isCslSubchannel) {
                            return (
                              <details className="group rounded-lg border border-md-outline-variant bg-md-surface-lowest p-2">
                                <summary className="text-[10px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer select-none inline-flex items-center gap-1">
                                  <ChevronRight className="w-3 h-3 transition-transform group-open:rotate-90" />
                                  Reasignar este canal manualmente (avanzado)
                                </summary>
                                <div className="mt-2">{pickerBody}</div>
                              </details>
                            );
                          }
                          return pickerBody;
                        })()}

                        {/* Quick Assign: Folder -> Contextual Variant Category */}
                        {isFolder && !sem.isCslGroup && (() => {
                          const variantCtx = getContextualVariantFolderGroups(
                            nodePath,
                            quickAssignShowAllVariant
                          );
                          const targetScope = detectVariantScopeFromPath(nodePath);
                          const scopedAssignments =
                            targetScope === 'shared'
                              ? bundle.rigDefinition.variantFolders
                              : bundle.rigDefinition.viewVariantFolders?.[targetScope] || {};
                          const cardByField = new Map(VARIANT_CARDS.map((c) => [c.field, c]));
                          return (
                            <div className="p-2.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-md-on-surface truncate">
                                  <span>Asignar como Variantes</span>
                                  <InfoTip
                                    title="Carpetas de Variantes"
                                    text="Conecta una carpeta con múltiples estados (bocas, ojos, cejas, poses de brazos o manos). Si está en View-*, se asigna solo a esa vista; si está en Shared/, se comparte entre vistas."
                                  />
                                </span>
                                {(variantCtx.isFiltered || quickAssignShowAllVariant) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setQuickAssignShowAllVariant((v) => !v);
                                      setQuickAssignVariantField('');
                                    }}
                                    className="text-[10px] text-md-primary hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                                  >
                                    {quickAssignShowAllVariant
                                      ? 'Solo contexto'
                                      : variantCtx.isRootContainer
                                        ? 'Elegir igual'
                                        : `Ver todas (${variantCtx.totalCount})`}
                                  </button>
                                )}
                              </div>
                              {variantCtx.isRootContainer && !quickAssignShowAllVariant ? (
                                <p className="text-[10px] text-md-on-surface-variant leading-relaxed bg-md-surface-low border border-md-outline-variant/60 rounded px-2 py-1.5">
                                  Carpeta raíz de vista: selecciona una subcarpeta (<span className="font-mono">Mouth</span>, <span className="font-mono">Eye-Left</span>, <span className="font-mono">Arm-Left-Over</span>, etc.) para asignarla.
                                </p>
                              ) : (
                                <>
                                  <div className="text-[10px] text-md-on-surface-variant truncate">
                                    Ámbito: <span className="text-md-on-surface font-medium">{VIEW_LABELS[targetScope]} · {variantCtx.contextLabel}</span>
                                    {!quickAssignShowAllVariant && variantCtx.hiddenCount > 0 && (
                                      <span> · {variantCtx.shownCount} de {variantCtx.totalCount}</span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <select
                                      value={quickAssignVariantField}
                                      onChange={(e) =>
                                        setQuickAssignVariantField(
                                          e.target.value as keyof VariantGroupAssignments | ''
                                        )
                                      }
                                      className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                                    >
                                      <option value="">-- Elegir categoría --</option>
                                      {variantCtx.groups.map((grp) => (
                                        <optgroup key={grp.id} label={grp.label}>
                                          {grp.fields.map((field) => {
                                            const card = cardByField.get(field);
                                            if (!card) return null;
                                            const has = Boolean(scopedAssignments[field]);
                                            return (
                                              <option key={field} value={field}>
                                                {has ? '● ' : '○ '}
                                                {card.title.split(' (')[0]}
                                              </option>
                                            );
                                          })}
                                        </optgroup>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={!quickAssignVariantField}
                                      onClick={() => {
                                        if (!quickAssignVariantField) return;
                                        handleVariantFolderChange(quickAssignVariantField, nodePath, targetScope);
                                        setPsdStandardNotice(`Carpeta asignada a variantes (${VIEW_LABELS[targetScope]}).`);
                                        setQuickAssignVariantField('');
                                      }}
                                      className="px-2.5 py-1 text-[11px] font-medium rounded bg-md-primary disabled:opacity-35 text-md-on-primary cursor-pointer shrink-0"
                                    >
                                      Asignar
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })()}

                        {/* Collapsible Inline Custom Rig Slot Creator (pre-filled with selected node) */}
                        <div className="rounded-lg bg-md-surface-lowest border border-md-outline-variant overflow-hidden">
                          <button
                            type="button"
                            onClick={() => {
                              setCustomSourceKind(selectedTreeNode.type);
                              setCustomSourcePath(nodePath);
                              setCustomLabel((prev) =>
                                customSourcePath === nodePath && prev ? prev : selectedTreeNode.name
                              );
                              setShowInlineCustomForm((v) => !v);
                            }}
                            title="Convierte esta capa o carpeta en un accesorio acoplado al rig (lentes, bufanda, cola, aura)"
                            className="w-full px-2.5 py-2 flex items-center justify-between text-[11px] font-medium text-md-on-surface hover:bg-md-surface-container cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Plus className="w-3 h-3 text-md-primary" />
                              Usar como accesorio Custom
                            </span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 text-md-on-surface-variant transition-transform ${
                                showInlineCustomForm ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                          {showInlineCustomForm && (
                            <div className="p-2.5 pt-1 border-t border-md-outline-variant space-y-2 text-xs">
                              <label className="space-y-1 block">
                                <span className="text-[10px] text-md-on-surface-variant">Nombre</span>
                                <input
                                  type="text"
                                  value={customLabel}
                                  onChange={(e) => setCustomLabel(e.target.value)}
                                  placeholder="Ej. Lentes, Bufanda, Cola..."
                                  className="w-full px-2 py-1 text-[11px] bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                                />
                              </label>
                              <div className="grid grid-cols-2 gap-2">
                                <label className="space-y-1">
                                  <span className="text-[10px] text-md-on-surface-variant">Padre</span>
                                  <select
                                    value={customParent}
                                    onChange={(e) => {
                                      const p = e.target.value as CustomSlotParent;
                                      setCustomParent(p);
                                      const match = PARENT_OPTIONS.find((o) => o.id === p);
                                      if (match) setCustomAxis(match.defaultAxis);
                                    }}
                                    className="w-full px-1.5 py-1 text-[11px] bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                                  >
                                    <optgroup label="Cabeza">
                                      {PARENT_OPTIONS.filter((o) => o.defaultAxis === 'head').map((o) => (
                                        <option key={o.id} value={o.id}>
                                          {o.label.split(' (')[0]}
                                        </option>
                                      ))}
                                    </optgroup>
                                    <optgroup label="Cuerpo">
                                      {PARENT_OPTIONS.filter((o) => o.defaultAxis === 'body' && o.id !== 'root').map((o) => (
                                        <option key={o.id} value={o.id}>
                                          {o.label.split(' (')[0]}
                                        </option>
                                      ))}
                                    </optgroup>
                                    <optgroup label="Global">
                                      {PARENT_OPTIONS.filter((o) => o.id === 'root').map((o) => (
                                        <option key={o.id} value={o.id}>
                                          {o.label.split(' (')[0]}
                                        </option>
                                      ))}
                                    </optgroup>
                                  </select>
                                </label>
                                <label className="space-y-1">
                                  <span className="text-[10px] text-md-on-surface-variant">Profundidad Z</span>
                                  <select
                                    value={customDepth}
                                    onChange={(e) => setCustomDepth(e.target.value as CustomSlotDepth)}
                                    className="w-full px-1.5 py-1 text-[11px] bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                                  >
                                    {DEPTH_OPTIONS.map((d) => (
                                      <option key={d.id} value={d.id}>
                                        {d.label.split(' (')[0]}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="text-[10px] text-md-on-surface-variant">Vistas:</span>
                                <button
                                  type="button"
                                  onClick={() => setCustomViewsMode('all')}
                                  className={`px-2 py-0.5 rounded border cursor-pointer ${
                                    customViewsMode === 'all'
                                      ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                                      : 'border-md-outline-variant text-md-on-surface-variant'
                                  }`}
                                >
                                  Todas
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCustomViewsMode('subset')}
                                  className={`px-2 py-0.5 rounded border cursor-pointer ${
                                    customViewsMode === 'subset'
                                      ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                                      : 'border-md-outline-variant text-md-on-surface-variant'
                                  }`}
                                >
                                  Elegir
                                </button>
                                {customViewsMode === 'subset' &&
                                  VIEW_OPTIONS.map((v) => (
                                    <label
                                      key={v.id}
                                      className="inline-flex items-center gap-1 text-[10px] text-md-on-surface cursor-pointer"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={customSelectedViews.includes(v.id)}
                                        className="accent-md-primary"
                                        onChange={() =>
                                          setCustomSelectedViews((prev) =>
                                            prev.includes(v.id)
                                              ? prev.filter((x) => x !== v.id)
                                              : [...prev, v.id]
                                          )
                                        }
                                      />
                                      {v.label}
                                    </label>
                                  ))}
                              </div>

                              <details className="group">
                                <summary className="text-[10px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer select-none inline-flex items-center gap-1">
                                  <ChevronRight className="w-2.5 h-2.5 transition-transform group-open:rotate-90" />
                                  Eje y pivote inicial
                                </summary>
                                <div className="mt-1.5 grid grid-cols-2 gap-2">
                                  <select
                                    value={customAxis}
                                    onChange={(e) => setCustomAxis(e.target.value as 'head' | 'body')}
                                    className="px-1.5 py-1 text-[10px] bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                                  >
                                    <option value="head">Sigue Cabeza</option>
                                    <option value="body">Sigue Cuerpo</option>
                                  </select>
                                  <select
                                    value={customPivot9}
                                    onChange={(e) => setCustomPivot9(e.target.value as Pivot9)}
                                    className="px-1.5 py-1 text-[10px] bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                                  >
                                    <option value="middle-center">Centro</option>
                                    <option value="top-center">Sup. Centro</option>
                                    <option value="bottom-center">Inf. Centro</option>
                                    <option value="middle-left">Centro Izq.</option>
                                    <option value="middle-right">Centro Der.</option>
                                  </select>
                                </div>
                              </details>

                              <button
                                type="button"
                                onClick={() => {
                                  handleAddCustomSlot();
                                  setShowInlineCustomForm(false);
                                  setPsdStandardNotice(`Accesorio Custom creado desde "${selectedTreeNode.name}".`);
                                }}
                                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-md bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                Añadir como Custom Slot
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}

              {/* MODE B: UNIFIED RIG INSPECTOR BY VIEW (no isolated Partes Base / Variantes / Custom islands) */}
              {(!selectedTreeNode || centerTab === 'summary') && (() => {
                const statusBadgeFor = (
                  st: 'own' | 'inherited_shared' | 'mirrored' | 'partial' | 'empty',
                  opts?: { optional?: boolean; hasTriplet?: boolean }
                ): { txt: string; cls: string } => {
                  if (st === 'own') {
                    return {
                      txt: opts?.hasTriplet ? 'Propia · C·S·L' : 'Propia',
                      cls: 'text-emerald-700 dark:text-emerald-300',
                    };
                  }
                  if (st === 'inherited_shared') {
                    return {
                      txt: opts?.hasTriplet ? 'Shared · C·S·L' : 'Shared',
                      cls: 'text-cyan-700 dark:text-cyan-300',
                    };
                  }
                  if (st === 'mirrored') {
                    return { txt: 'Espejo', cls: 'text-md-primary' };
                  }
                  if (st === 'partial') {
                    return { txt: 'Parcial', cls: 'text-amber-700 dark:text-amber-300' };
                  }
                  return {
                    txt: opts?.optional ? 'Opcional' : 'Vacío',
                    cls: 'text-md-on-surface-variant',
                  };
                };

                const renderVariantThumbStrip = (vState: UnifiedVariantState) => {
                  const fp = vState.effectiveFolderPath;
                  if (!fp) return null;
                  if (vState.kind === 'mouth') {
                    const items = scanMouthFolder(bundle.rawLayers, fp).slice(0, 18);
                    return (
                      <div className="flex gap-1 overflow-x-auto pb-1 studio-scroll">
                        {items.map((item) => (
                          <div
                            key={item.rawPath}
                            className="w-12 shrink-0 rounded bg-md-surface-low border border-md-outline-variant p-0.5 flex flex-col items-center"
                            title={item.label}
                          >
                            <div className="w-9 h-7 flex items-center justify-center overflow-hidden">
                              {thumbnails[item.rawPath] ? (
                                <img src={thumbnails[item.rawPath]} alt={item.label} className="max-w-full max-h-full object-contain" />
                              ) : null}
                            </div>
                            <span className="text-[8px] font-mono truncate w-full text-center text-md-on-surface">{item.label}</span>
                          </div>
                        ))}
                      </div>
                    );
                  }
                  if (vState.kind === 'eye') {
                    const items = scanEyeFolder(bundle.rawLayers, fp);
                    return (
                      <div className="flex gap-1 overflow-x-auto pb-1 studio-scroll">
                        {items.map((item) => (
                          <div
                            key={item.stateName}
                            className="w-14 shrink-0 rounded bg-md-surface-low border border-md-outline-variant p-0.5 flex flex-col items-center"
                            title={item.stateName}
                          >
                            <div className="w-10 h-7 flex items-center justify-center overflow-hidden">
                              {thumbnails[item.previewPath] ? (
                                <img src={thumbnails[item.previewPath]} alt={item.stateName} className="max-w-full max-h-full object-contain" />
                              ) : null}
                            </div>
                            <span className="text-[8px] truncate w-full text-center text-md-on-surface">{item.stateName}</span>
                          </div>
                        ))}
                      </div>
                    );
                  }
                  const items = scanSimpleFolder(bundle.rawLayers, fp).slice(0, 16);
                  return (
                    <div className="flex gap-1 overflow-x-auto pb-1 studio-scroll">
                      {items.map((item) => (
                        <div
                          key={item.rawPath}
                          className="w-12 shrink-0 rounded bg-md-surface-low border border-md-outline-variant p-0.5 flex flex-col items-center"
                          title={item.label}
                        >
                          <div className="w-9 h-7 flex items-center justify-center overflow-hidden">
                            {thumbnails[item.rawPath] ? (
                              <img src={thumbnails[item.rawPath]} alt={item.label} className="max-w-full max-h-full object-contain" />
                            ) : null}
                          </div>
                          <span className="text-[8px] truncate w-full text-center text-md-on-surface">{item.label}</span>
                        </div>
                      ))}
                    </div>
                  );
                };

                const renderCompactSlotActions = (
                  slot: RemapSlotSpec,
                  inheritance: ReturnType<UnifiedViewRow extends never ? never : () => Extract<UnifiedViewRow, { kind: 'slot' }>['inheritance']>
                ) => {
                  const mapped = inheritance.mappedRawPath || '';
                  const hasSharedSource = Boolean(
                    inheritance.inheritableSharedSlot &&
                      (bundle.slotMap[inheritance.inheritableSharedSlot] ||
                        bundle.nodes[inheritance.inheritableSharedSlot])
                  );
                  return (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPickerState({
                            kind: 'base',
                            title: slot.label,
                            targetDescription:
                              inheritance.status === 'inherited_shared'
                                ? `Crear override propio para ${slot.label} (actualmente hereda de Shared)`
                                : `Asignar: ${slot.label} (${slot.defaultRawPath})`,
                            currentPath: mapped,
                            mode: 'layer',
                            filterHint: inferCanonicalSlotFilterHint(
                              slot.internalPath,
                              slot.defaultRawPath,
                              slot.label,
                              false
                            ),
                            internalPath: slot.internalPath,
                            defaultRawPath: slot.defaultRawPath,
                          })
                        }
                        className="flex-1 min-w-0 px-2 py-1 text-[10px] bg-md-surface-low hover:bg-md-surface-container border border-md-outline-variant rounded text-md-on-surface cursor-pointer text-left truncate"
                      >
                        {inheritance.status === 'inherited_shared'
                          ? 'Usar propio en esta vista…'
                          : mapped
                            ? 'Cambiar…'
                            : 'Elegir…'}
                      </button>
                      {inheritance.status === 'own' && hasSharedSource && (
                        <button
                          type="button"
                          onClick={() => handleRemapChange(slot.internalPath, '')}
                          title="Quitar override de esta vista y volver a heredar desde Shared"
                          className="px-2 py-1 text-[10px] rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-cyan-700 dark:text-cyan-300 cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          Volver a Shared
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleTriggerSlotPngUpload(slot.internalPath, slot.defaultRawPath)}
                        className="px-2 py-1 text-[10px] rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface cursor-pointer shrink-0"
                        title="Subir PNG/WebP y asignarlo a este slot"
                      >
                        PNG
                      </button>
                    </div>
                  );
                };

                const renderVariantControls = (
                  vState: UnifiedVariantState,
                  scope: RigLayerViewScope,
                  rowKey: string,
                  expanded: boolean
                ) => {
                  const isView = scope !== 'shared';
                  const hasShared = Boolean(vState.sharedFolderPath);
                  const canResetToShared = isView && vState.status === 'own' && hasShared;
                  return (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setPickerState({
                              kind: 'variant',
                              title: isView ? `${VIEW_LABELS[scope]} · ${vState.title}` : vState.title,
                              targetDescription:
                                vState.status === 'inherited_shared'
                                  ? `Carpeta propia en ${VIEW_LABELS[scope]} (reemplaza la herencia de Shared)`
                                  : `Carpeta de variantes (${VIEW_LABELS[scope]}): ${vState.title}`,
                              currentPath: vState.ownFolderPath || '',
                              mode: 'folder',
                              filterHint: inferVariantFilterHint(vState.field, vState.title),
                              variantField: vState.field,
                              variantScope: scope,
                            })
                          }
                          className="flex-1 min-w-0 px-2 py-1 text-[10px] bg-md-surface-low hover:bg-md-surface-container border border-md-outline-variant rounded text-md-on-surface cursor-pointer text-left truncate"
                        >
                          {vState.status === 'inherited_shared'
                            ? 'Usar propio en esta vista…'
                            : vState.ownFolderPath
                              ? 'Cambiar carpeta…'
                              : 'Elegir carpeta…'}
                        </button>
                        {canResetToShared && (
                          <button
                            type="button"
                            onClick={() => handleVariantFolderChange(vState.field, '', scope)}
                            className="px-2 py-1 text-[10px] rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-cyan-700 dark:text-cyan-300 cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            Volver a Shared
                          </button>
                        )}
                        {vState.effectiveFolderPath && (
                          <button
                            type="button"
                            onClick={() => focusTreePath(vState.effectiveFolderPath!, true)}
                            title="Seleccionar esta carpeta en el árbol"
                            className="px-1.5 py-1 text-[10px] rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface cursor-pointer shrink-0"
                          >
                            Árbol
                          </button>
                        )}
                      </div>
                      {expanded && vState.count > 0 && renderVariantThumbStrip(vState)}
                    </div>
                  );
                };

                const searchLow = slotSearch.trim().toLowerCase();
                const rowMatches = (row: UnifiedViewRow): boolean => {
                  if (summaryFilter === 'missing') {
                    const st =
                      row.kind === 'slot'
                        ? row.inheritance.status
                        : row.kind === 'variant'
                          ? row.state.status
                          : row.kind === 'custom'
                            ? 'own'
                            : row.status;
                    if (st !== 'empty' && st !== 'partial') return false;
                  } else if (summaryFilter === 'variants') {
                    if (row.kind !== 'variant' && row.kind !== 'variant_pair') return false;
                  } else if (summaryFilter === 'custom') {
                    if (row.kind !== 'custom') return false;
                  }
                  if (!searchLow) return true;
                  if (row.label.toLowerCase().includes(searchLow)) return true;
                  if (row.kind === 'slot') {
                    return (
                      row.slot.internalPath.toLowerCase().includes(searchLow) ||
                      (row.inheritance.effectiveRawPath || '').toLowerCase().includes(searchLow)
                    );
                  }
                  if (row.kind === 'variant') {
                    return (row.state.effectiveFolderPath || '').toLowerCase().includes(searchLow);
                  }
                  if (row.kind === 'depth_group') {
                    return row.members.some((m) =>
                      (m.inheritance.effectiveRawPath || m.slot.internalPath).toLowerCase().includes(searchLow)
                    );
                  }
                  if (row.kind === 'variant_pair') {
                    return row.members.some((m) =>
                      (m.state.effectiveFolderPath || '').toLowerCase().includes(searchLow)
                    );
                  }
                  return row.customSlot.parentSlotId.toLowerCase().includes(searchLow);
                };

                const renderUnifiedRow = (row: UnifiedViewRow, secScope: RigLayerViewScope) => {
                  const isRowOpen = Boolean(expandedSubItems[row.id]);
                  const toggleRow = () =>
                    setExpandedSubItems((prev) => ({ ...prev, [row.id]: !isRowOpen }));

                  if (row.kind === 'slot') {
                    const thumb = row.inheritance.effectiveRawPath
                      ? thumbnails[row.inheritance.effectiveRawPath]
                      : undefined;
                    const badge = statusBadgeFor(row.inheritance.status, {
                      optional: row.slot.optional,
                      hasTriplet: row.tripletInfo.hasTriplet,
                    });
                    const subText =
                      row.inheritance.status === 'inherited_shared'
                        ? `Hereda: ${row.inheritance.effectiveRawPath || row.inheritance.sharedSourceSlot}`
                        : row.inheritance.status === 'mirrored'
                          ? `Espejo de: ${row.inheritance.effectiveRawPath || row.slot.defaultRawPath}`
                          : row.inheritance.mappedRawPath || row.slot.defaultRawPath;

                    return (
                      <div key={row.id} className="p-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded bg-md-surface-low border border-md-outline-variant flex items-center justify-center overflow-hidden shrink-0">
                              {thumb ? (
                                <img src={thumb} alt={row.label} className="max-w-full max-h-full object-contain" />
                              ) : (
                                <FileImage className="w-3 h-3 text-md-on-surface-variant" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 min-w-0">
                                <span className="text-[11px] font-medium text-md-on-surface truncate">
                                  {row.label}
                                </span>
                                {row.isOverlayShadow && (
                                  <span className="px-1 rounded border border-md-outline-variant bg-md-surface-container text-[8px] font-mono text-md-on-surface-variant shrink-0">
                                    Sombra
                                  </span>
                                )}
                              </div>
                              <div className="text-[9px] font-mono text-md-on-surface-variant truncate">
                                {subText}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {row.subChannelPaths.length > 0 && (
                              <button
                                type="button"
                                onClick={toggleRow}
                                title="Desplegar canales Color / Sombra / Línea"
                                className="p-0.5 rounded hover:bg-md-surface-container text-md-on-surface-variant cursor-pointer"
                              >
                                {isRowOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                              </button>
                            )}
                            <span className={`text-[10px] font-mono ${badge.cls}`}>
                              {badge.txt}
                            </span>
                          </div>
                        </div>
                        {renderCompactSlotActions(row.slot, row.inheritance)}
                        {isRowOpen && row.subChannelPaths.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {row.subChannelPaths.map((ch) => (
                              <button
                                key={ch.rawPath}
                                type="button"
                                onClick={() => focusTreePath(ch.rawPath, false)}
                                title={`Ir a ${ch.rawPath} en el árbol`}
                                className="px-1.5 py-0.5 rounded border border-amber-600/35 bg-amber-500/10 text-[9px] font-mono text-amber-800 dark:text-amber-300 hover:brightness-95 cursor-pointer"
                              >
                                {ch.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (row.kind === 'depth_group') {
                    const badge = statusBadgeFor(row.status);
                    return (
                      <div key={row.id} className="p-2 space-y-1.5">
                        <button
                          type="button"
                          onClick={toggleRow}
                          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0 text-[11px] font-medium text-md-on-surface">
                            {isRowOpen ? (
                              <ChevronDown className="w-3 h-3 text-md-on-surface-variant shrink-0" />
                            ) : (
                              <ChevronRight className="w-3 h-3 text-md-on-surface-variant shrink-0" />
                            )}
                            <span className="truncate">{row.label}</span>
                            <span className="px-1 rounded border border-purple-600/35 bg-purple-500/12 text-[8px] font-mono text-purple-800 dark:text-purple-300 shrink-0">
                              U/O
                            </span>
                          </span>
                          <span className={`text-[10px] font-mono shrink-0 ${badge.cls}`}>
                            {badge.txt}
                          </span>
                        </button>
                        {isRowOpen && (
                          <div className="pl-3 space-y-2 border-l border-purple-500/30">
                            {row.members.map((m) => {
                              const mb = statusBadgeFor(m.inheritance.status, { optional: true });
                              return (
                                <div key={m.slot.internalPath} className="space-y-1">
                                  <div className="flex items-center justify-between gap-2 text-[10px]">
                                    <span className="font-mono text-md-on-surface">{m.roleLabel}</span>
                                    <span className={`font-mono ${mb.cls}`}>{mb.txt}</span>
                                  </div>
                                  <div className="text-[9px] font-mono text-md-on-surface-variant truncate">
                                    {m.inheritance.effectiveRawPath || m.slot.defaultRawPath}
                                  </div>
                                  {renderCompactSlotActions(m.slot, m.inheritance)}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (row.kind === 'variant') {
                    const badge = statusBadgeFor(row.state.status, { optional: true });
                    return (
                      <div key={row.id} className="p-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={toggleRow}
                            className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                          >
                            {isRowOpen ? (
                              <ChevronDown className="w-3 h-3 text-md-on-surface-variant shrink-0" />
                            ) : (
                              <ChevronRight className="w-3 h-3 text-md-on-surface-variant shrink-0" />
                            )}
                            <span className="text-[11px] font-medium text-md-on-surface truncate">
                              {row.label}
                            </span>
                            <span className="px-1 rounded border border-emerald-600/35 bg-emerald-500/12 text-[8px] font-mono text-emerald-800 dark:text-emerald-300 shrink-0">
                              Var{row.state.count > 0 ? ` · ${row.state.count}` : ''}
                            </span>
                          </button>
                          <span className={`text-[10px] font-mono shrink-0 ${badge.cls}`}>
                            {badge.txt}
                          </span>
                        </div>
                        {row.state.effectiveFolderPath && (
                          <div className="text-[9px] font-mono text-md-on-surface-variant truncate pl-4">
                            {row.state.status === 'inherited_shared'
                              ? `Hereda: ${row.state.effectiveFolderPath}`
                              : row.state.status === 'mirrored'
                                ? `Espejo de: ${row.state.effectiveFolderPath}`
                                : row.state.effectiveFolderPath}
                          </div>
                        )}
                        {renderVariantControls(row.state, secScope, row.id, isRowOpen)}
                      </div>
                    );
                  }

                  if (row.kind === 'variant_pair') {
                    const badge = statusBadgeFor(row.status, { optional: true });
                    return (
                      <div key={row.id} className="p-2 space-y-1.5">
                        <button
                          type="button"
                          onClick={toggleRow}
                          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0 text-[11px] font-medium text-md-on-surface">
                            {isRowOpen ? (
                              <ChevronDown className="w-3 h-3 text-md-on-surface-variant shrink-0" />
                            ) : (
                              <ChevronRight className="w-3 h-3 text-md-on-surface-variant shrink-0" />
                            )}
                            <span className="truncate">{row.label}</span>
                            <span className="px-1 rounded border border-purple-600/35 bg-purple-500/12 text-[8px] font-mono text-purple-800 dark:text-purple-300 shrink-0">
                              U/O
                            </span>
                          </span>
                          <span className={`text-[10px] font-mono shrink-0 ${badge.cls}`}>
                            {badge.txt}
                          </span>
                        </button>
                        {isRowOpen && (
                          <div className="pl-3 space-y-2 border-l border-purple-500/30">
                            {row.members.map((m) => {
                              const mb = statusBadgeFor(m.state.status, { optional: true });
                              return (
                                <div key={m.state.field} className="space-y-1">
                                  <div className="flex items-center justify-between gap-2 text-[10px]">
                                    <span className="font-mono text-md-on-surface">
                                      {m.roleLabel} {m.state.count > 0 ? `(${m.state.count} var.)` : ''}
                                    </span>
                                    <span className={`font-mono ${mb.cls}`}>{mb.txt}</span>
                                  </div>
                                  {m.state.effectiveFolderPath && (
                                    <div className="text-[9px] font-mono text-md-on-surface-variant truncate">
                                      {m.state.effectiveFolderPath}
                                    </div>
                                  )}
                                  {renderVariantControls(m.state, secScope, `${row.id}:${m.state.field}`, true)}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  }

                  // Custom accessory row
                  const src = row.customSlot.sourcePaths[0] || '';
                  const thumb = src ? thumbnails[src] : undefined;
                  return (
                    <div key={row.id} className="p-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (src) focusTreePath(src, !bundle.rawLayers[src]);
                        }}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="w-6 h-6 rounded bg-md-surface-low border border-md-outline-variant flex items-center justify-center overflow-hidden shrink-0">
                          {thumb ? (
                            <img src={thumb} alt={row.customSlot.label} className="max-w-full max-h-full object-contain" />
                          ) : (
                            <Layers className="w-3 h-3 text-md-on-surface-variant" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-md-on-surface truncate">
                            {row.customSlot.label}
                          </div>
                          <div className="text-[9px] text-md-on-surface-variant truncate">
                            Custom · {row.customSlot.parentSlotId} · {row.customSlot.zPosition}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomSlot(row.customSlot.id)}
                        title="Eliminar accesorio Custom"
                        className="p-1 rounded border border-md-outline-variant text-md-on-surface-variant hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                };

                const viewSections = unifiedSections.filter((s) => Boolean(s.angle));

                return (
                  <div className="space-y-2.5">
                    {/* Compact Readiness + Clickable Quick View Strip */}
                    <div className="p-2.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-md-on-surface">
                          <span
                            className={`w-2 h-2 rounded-sm ${
                              effectiveReadiness.mvpReady ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                          />
                          <span>Mínimo Viable</span>
                        </span>
                        <span
                          className={`text-[10px] font-medium ${
                            effectiveReadiness.mvpReady
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {effectiveReadiness.mvpReady ? 'Listo para animar' : 'Faltan piezas base'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1">
                        {effectiveReadiness.mvpChecks.map((chk) => (
                          <div
                            key={chk.id}
                            className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border ${
                              chk.ok
                                ? 'border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                                : 'border-amber-600/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                            }`}
                          >
                            {chk.ok ? (
                              <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            )}
                            <span className="truncate">{chk.label}</span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap gap-1 pt-1 border-t border-md-outline-variant/60">
                        {viewSections.map((vs) => {
                          const isCurrent = vs.angle === previewAng;
                          const dotCls =
                            vs.status === 'ready'
                              ? 'bg-emerald-500'
                              : vs.status === 'partial'
                                ? 'bg-amber-500'
                                : 'bg-md-outline-variant';
                          return (
                            <button
                              key={vs.id}
                              type="button"
                              onClick={() => {
                                if (vs.angle && vs.status !== 'inactive') {
                                  setPreviewAng(vs.angle);
                                }
                                setExpandedSummaryGroups((prev) => ({
                                  ...prev,
                                  [vs.id]: true,
                                }));
                              }}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] cursor-pointer ${
                                isCurrent
                                  ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                                  : 'border-md-outline-variant bg-md-surface-low text-md-on-surface-variant hover:text-md-on-surface'
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${dotCls}`} />
                              <span>{vs.label.replace('Vista ', '').replace(' (0)', '')}</span>
                              <span className="font-mono tabular-nums opacity-75">
                                {vs.filledCount}/{vs.totalCount}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {bundle.rigDefinition.rigMode === 'flexible_standard' && (
                        <label className="flex items-center gap-2 pt-1 text-[10px] text-md-on-surface cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(bundle.rigDefinition.disableFrontalAutoMirror)}
                            onChange={(e) =>
                              applyDefinitionUpdate({
                                ...bundle.rigDefinition,
                                disableFrontalAutoMirror: e.target.checked,
                              })
                            }
                            className="accent-md-primary"
                          />
                          <span>Personaje asimétrico (desactiva espejo automático en Frontal)</span>
                        </label>
                      )}
                    </div>

                    {/* Quick Filter Bar + Search + Auto-detect variants */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 flex-wrap">
                          {(
                            [
                              ['all', 'Todas'],
                              ['missing', 'Faltantes'],
                              ['variants', 'Variantes'],
                              ['custom', `Custom (${bundle.rigDefinition.customSlots.length})`],
                            ] as const
                          ).map(([id, lbl]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setSummaryFilter(id)}
                              className={`px-2 py-0.5 text-[10px] rounded border cursor-pointer whitespace-nowrap ${
                                summaryFilter === id
                                  ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                                  : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={handleAutoDetectVariants}
                          title="Escanea carpetas estándar (Mouth, Eye-*, Brow-*, Arm-*, Hands) y asigna las vacías"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-primary cursor-pointer shrink-0"
                        >
                          <Sparkles className="w-2.5 h-2.5" />
                          Auto
                        </button>
                      </div>
                      <div className="relative">
                        <Search className="w-3 h-3 text-md-on-surface-variant absolute left-2 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={slotSearch}
                          onChange={(e) => setSlotSearch(e.target.value)}
                          placeholder="Buscar pieza, variante o ruta..."
                          className="w-full pl-7 pr-2 py-1 text-[11px] bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface"
                        />
                      </div>
                    </div>

                    {/* Unified Sections (per View + Shared + Extras) */}
                    <div className="space-y-1.5">
                      {unifiedSections.map((sec) => {
                        const visibleRows = sec.rows.filter(rowMatches);
                        if ((summaryFilter !== 'all' || searchLow) && visibleRows.length === 0) {
                          return null;
                        }
                        const defaultOpen =
                          Boolean(searchLow) ||
                          summaryFilter !== 'all' ||
                          sec.angle === previewAng;
                        const isOpen =
                          expandedSummaryGroups[sec.id] !== undefined
                            ? expandedSummaryGroups[sec.id]
                            : defaultOpen;
                        const secScope: RigLayerViewScope = sec.angle || 'shared';

                        return (
                          <div
                            key={sec.id}
                            className="rounded-lg border border-md-outline-variant bg-md-surface-lowest overflow-hidden"
                          >
                            <div className="flex items-center justify-between gap-1 pr-1.5 hover:bg-md-surface-container">
                              <button
                                type="button"
                                onClick={() => {
                                  if (sec.angle && sec.status !== 'inactive') {
                                    setPreviewAng(sec.angle);
                                  }
                                  setExpandedSummaryGroups((prev) => ({
                                    ...prev,
                                    [sec.id]: !isOpen,
                                  }));
                                }}
                                title={sec.hint}
                                className="flex-1 min-w-0 px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                              >
                                <span className="inline-flex items-center gap-1.5 min-w-0 text-[11px] font-medium text-md-on-surface">
                                  {isOpen ? (
                                    <ChevronDown className="w-3 h-3 text-md-on-surface-variant shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3 text-md-on-surface-variant shrink-0" />
                                  )}
                                  <span className="truncate">{sec.label}</span>
                                </span>
                                <span
                                  className={`text-[10px] font-mono tabular-nums shrink-0 ${
                                    sec.status === 'ready'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : sec.status === 'partial'
                                        ? 'text-amber-700 dark:text-amber-300'
                                        : 'text-md-on-surface-variant/70'
                                  }`}
                                >
                                  {sec.filledCount}/{sec.totalCount}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenSelectivePsdPicker({
                                    mode: 'import',
                                    targetFolder: sec.targetPsdFolder,
                                  });
                                }}
                                title={`Importar carpeta o capas desde un .PSD hacia ${sec.targetPsdFolder}/`}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-lowest text-[10px] font-medium text-md-primary cursor-pointer shrink-0 whitespace-nowrap"
                              >
                                <FileUp className="w-2.5 h-2.5" />
                                <span>.PSD</span>
                              </button>
                            </div>
                            {isOpen && (
                              <div className="divide-y divide-md-outline-variant/70 border-t border-md-outline-variant/70">
                                {visibleRows.length === 0 ? (
                                  <div className="p-3 text-[10px] text-md-on-surface-variant text-center">
                                    Sin elementos para este filtro.
                                  </div>
                                ) : (
                                  visibleRows.map((row) => renderUnifiedRow(row, secScope))
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Assembled Live Preview & View Readiness Matrix */}
        <div className="order-1 lg:order-3 lg:col-span-4 space-y-4">
          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-md-outline-variant flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-md-on-surface">
                <Eye className="w-3.5 h-3.5 text-md-primary" />
                Vista Previa Ensamblada
              </div>
              <div className="flex items-center gap-1">
                {(['full', 'bust', 'head'] as CameraViewId[]).map((cam) => (
                  <button
                    key={cam}
                    type="button"
                    onClick={() => setPreviewCam(cam)}
                    className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
                      previewCam === cam
                        ? 'bg-md-primary text-md-on-primary font-medium'
                        : 'text-md-on-surface-variant hover:bg-md-surface-container'
                    }`}
                  >
                    {cam === 'full' ? 'Completo' : cam === 'bust' ? 'Busto' : 'Cabeza'}
                  </button>
                ))}
              </div>
            </div>

            {/* View Selector Tabs */}
            <div className="px-3 py-2 border-b border-md-outline-variant/70 flex flex-wrap gap-1 bg-md-surface-lowest">
              {VIEW_OPTIONS.map((v) => {
                const info = effectiveReadiness.views.find((r) => r.ang === v.id);
                const disabled = info?.status === 'inactive';
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setPreviewAng(v.id)}
                    className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      previewAng === v.id
                        ? 'bg-md-primary text-md-on-primary font-medium'
                        : 'text-md-on-surface-variant hover:bg-md-surface-container hover:text-md-on-surface'
                    }`}
                  >
                    {v.label}
                  </button>
                );
              })}
            </div>

            {/* Live Rig Canvas */}
            <div className="relative h-[360px] bg-md-surface-lowest stage-checker flex items-center justify-center">
              <canvas ref={previewCanvasRef} className="w-full h-full block" />
              <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-md-surface-low/90 border border-md-outline-variant text-[10px] font-mono text-md-on-surface">
                {HEAD_ANGLE_LABELS[previewAng]}
              </div>
            </div>

            {/* Quick Test Toggles */}
            <div className="px-3 py-2.5 border-t border-md-outline-variant flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setPreviewBlink((v) => !v)}
                title="Prueba los estados de ojo cerrado (Blink) configurados en Variantes"
                className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer ${
                  previewBlink
                    ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                    : 'border-md-outline-variant text-md-on-surface-variant hover:bg-md-surface-container hover:text-md-on-surface'
                }`}
              >
                Parpadeo
              </button>
              <button
                type="button"
                onClick={() => setPreviewOpenMouth((v) => !v)}
                title="Prueba la boca abierta (carta D o abierta) para verificar alineación de boca"
                className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer ${
                  previewOpenMouth
                    ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                    : 'border-md-outline-variant text-md-on-surface-variant hover:bg-md-surface-container hover:text-md-on-surface'
                }`}
              >
                Boca Abierta
              </button>
              <button
                type="button"
                onClick={() => setPreviewFlipX((v) => !v)}
                title="Voltea horizontalmente la vista previa (como en espejo) para detectar asimetrías de dibujo"
                className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer ${
                  previewFlipX
                    ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                    : 'border-md-outline-variant text-md-on-surface-variant hover:bg-md-surface-container hover:text-md-on-surface'
                }`}
              >
                Espejo X
              </button>
              <button
                type="button"
                onClick={() => setPreviewSilhouette((v) => !v)}
                title="Convierte la vista en silueta sólida B/N para evaluar legibilidad de pose y diseño"
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded border cursor-pointer ${
                  previewSilhouette
                    ? 'border-md-primary/60 bg-md-on-surface text-md-surface font-medium'
                    : 'border-md-outline-variant text-md-on-surface-variant hover:bg-md-surface-container hover:text-md-on-surface'
                }`}
              >
                <Contrast className="w-3 h-3" />
                Silueta
              </button>
            </div>
          </div>

          {/* Collapsible Inheritance Matrix (single source of truth from unifiedSections) */}
          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowInheritanceMatrix((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-md-on-surface hover:bg-md-surface-container cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-md-primary" />
                <span>Herencia por Vista</span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                {(bundle.capabilities.tripletNodesCount ?? 0) > 0 && (
                  <span className="px-1.5 py-0.5 rounded border border-amber-600/35 bg-amber-500/12 text-[10px] font-mono tabular-nums text-amber-800 dark:text-amber-300">
                    C·S·L: {bundle.capabilities.tripletNodesCount}
                  </span>
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 text-md-on-surface-variant transition-transform ${
                    showInheritanceMatrix ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>
            {showInheritanceMatrix && (
              <div className="px-3.5 pb-3 pt-2 border-t border-md-outline-variant overflow-x-auto">
                <table className="w-full text-[10px] font-mono border-collapse">
                  <thead>
                    <tr className="text-md-on-surface-variant border-b border-md-outline-variant">
                      <th className="text-left py-1 pr-1.5 font-normal">Vista</th>
                      <th className="text-center py-1 px-0.5 font-normal">Cráneo</th>
                      <th className="text-center py-1 px-0.5 font-normal">Torso</th>
                      <th className="text-center py-1 px-0.5 font-normal">Cuello</th>
                      <th className="text-center py-1 px-0.5 font-normal">Ojos</th>
                      <th className="text-center py-1 px-0.5 font-normal">Boca</th>
                      <th className="text-center py-1 pl-0.5 font-normal">Brazos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-md-outline-variant/60">
                    {inheritanceMatrix.map((row) => (
                      <tr
                        key={row.angle}
                        onClick={() => {
                          setPreviewAng(row.angle);
                          setExpandedSummaryGroups((prev) => ({ ...prev, [row.angle]: true }));
                          setCenterTab('summary');
                        }}
                        className="hover:bg-md-surface-container cursor-pointer"
                        title={`Ir a ${row.label} en el Inspector y la vista previa`}
                      >
                        <td className="py-1.5 pr-1.5 text-md-on-surface whitespace-nowrap">
                          {row.label}
                        </td>
                        {row.cells.map((cell) => {
                          const style =
                            cell.status === 'own'
                              ? {
                                  txt: cell.hasTriplet ? 'C·S·L' : 'Propia',
                                  cls: 'border-emerald-600/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
                                }
                              : cell.status === 'inherited_shared'
                                ? {
                                    txt: cell.hasTriplet ? 'S·CSL' : 'Shared',
                                    cls: 'border-cyan-600/35 bg-cyan-500/12 text-cyan-800 dark:text-cyan-300',
                                  }
                                : cell.status === 'mirrored'
                                  ? {
                                      txt: 'Espejo',
                                      cls: 'border-md-primary/40 bg-md-secondary-container text-md-on-secondary-container',
                                    }
                                  : cell.status === 'na'
                                    ? { txt: 'N/A', cls: 'border-transparent text-md-on-surface-variant/45' }
                                    : { txt: '—', cls: 'border-transparent text-md-on-surface-variant/50' };
                          return (
                            <td key={cell.key} className="py-1 px-0.5 text-center">
                              <span className={`inline-block px-1 py-0.5 rounded border text-[9px] leading-none whitespace-nowrap ${style.cls}`}>
                                {style.txt}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Merged Collapsible Drawer: Auditoría .PSD y Herramientas (replaces Checklist + blind Anchor numeric inputs) */}
          {standardAudit && (
            <div className="bg-md-surface-low border border-md-outline-variant rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAuditDrawer((v) => !v)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-md-on-surface hover:bg-md-surface-container cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-md-primary" />
                  <span>Auditoría .PSD y Herramientas</span>
                </span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  <span
                    className={`text-[10px] font-mono ${
                      standardAudit.nonStandardCount === 0 && standardAudit.isStandardCanvas
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {standardAudit.nonStandardCount === 0
                      ? 'OK'
                      : `${standardAudit.nonStandardCount} alerta${standardAudit.nonStandardCount === 1 ? '' : 's'}`}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-md-on-surface-variant transition-transform ${
                      showAuditDrawer ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </button>

              {showAuditDrawer && (
                <div className="p-3.5 pt-2.5 border-t border-md-outline-variant space-y-2.5 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleAutoComputePivots}
                      title="Recalcula automáticamente pivotes y offsets por vista según los límites actuales de tus capas"
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-medium rounded border border-md-primary/40 bg-md-secondary-container text-md-on-secondary-container hover:brightness-95 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      Recalcular pivotes
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadNormalizedPsd(bundle)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                      title="Exporta un archivo .PSD respetando los cambios y nombres actuales"
                    >
                      <Download className="w-3 h-3" />
                      .PSD normalizado
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-md-outline-variant/60">
                    <span className="text-md-on-surface-variant">Lienzo estándar (2048×2048)</span>
                    <span
                      className={`font-mono ${
                        standardAudit.isStandardCanvas
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {standardAudit.canvasWidth}×{standardAudit.canvasHeight}
                    </span>
                  </div>

                  <div className="pt-1.5 border-t border-md-outline-variant/60 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-md-on-surface">Paridad de bocas A–H</span>
                      <span
                        className={`font-mono text-[10px] ${
                          standardAudit.allMouthChartsComplete
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {standardAudit.mouthChartParity.length === 0
                          ? 'Sin charts'
                          : standardAudit.allMouthChartsComplete
                            ? 'Completa'
                            : 'Incompleta'}
                      </span>
                    </div>
                    {standardAudit.mouthChartParity.length > 0 && (
                      <div className="space-y-1">
                        {standardAudit.mouthChartParity.map((item) => (
                          <div
                            key={item.chart}
                            className="flex items-center justify-between gap-2 text-[10px] px-2 py-0.5 rounded bg-md-surface-lowest border border-md-outline-variant/70"
                          >
                            <span className="font-mono text-md-on-surface truncate">{item.chart}</span>
                            <span
                              className={`font-mono shrink-0 ${
                                item.isComplete
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {item.isComplete
                                ? '8/8 (A–H)'
                                : `Falta: ${item.missingLetters.join(',')}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-1.5 border-t border-md-outline-variant/60 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-md-on-surface">Rutas no oficiales</span>
                      <span
                        className={`font-mono text-[10px] ${
                          standardAudit.nonStandardCount === 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {standardAudit.nonStandardCount === 0
                          ? '0 (estándar estricto)'
                          : `${standardAudit.nonStandardCount} por ajustar`}
                      </span>
                    </div>
                    {standardAudit.nonStandardCount > 0 && (
                      <div className="space-y-1">
                        {(showAllPathIssues
                          ? standardAudit.strictPathIssues
                          : standardAudit.strictPathIssues.slice(0, 5)
                        ).map((issue) => (
                          <div
                            key={`${issue.isFolder ? 'F' : 'L'}:${issue.rawPath}`}
                            className="text-[10px] px-2 py-1 rounded bg-md-surface-lowest border border-amber-600/30 space-y-0.5"
                          >
                            <button
                              type="button"
                              onClick={() => focusTreePath(issue.rawPath, Boolean(issue.isFolder))}
                              title={issue.isFolder ? 'Ir a esta carpeta en el árbol' : 'Ir a esta capa en el árbol'}
                              className="font-mono text-md-on-surface hover:text-md-primary hover:underline truncate block max-w-full text-left cursor-pointer"
                            >
                              {issue.isFolder ? `📁 ${issue.rawPath}` : issue.rawPath}
                            </button>
                            <div className="text-md-on-surface-variant">{issue.issue}</div>
                            {issue.suggestedPath && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleApplyNodeRename(
                                    issue.rawPath,
                                    issue.suggestedPath!,
                                    Boolean(issue.isFolder)
                                  )
                                }
                                className="text-[10px] font-mono text-md-primary hover:underline cursor-pointer truncate block max-w-full"
                              >
                                → Renombrar a {issue.suggestedPath}
                              </button>
                            )}
                          </div>
                        ))}
                        {standardAudit.strictPathIssues.length > 5 && (
                          <button
                            type="button"
                            onClick={() => setShowAllPathIssues((v) => !v)}
                            className="text-[10px] text-md-primary hover:underline cursor-pointer"
                          >
                            {showAllPathIssues
                              ? 'Ver menos'
                              : `Ver las ${standardAudit.strictPathIssues.length} rutas`}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {pickerState && (
        <LayerPickerModal
          isOpen={Boolean(pickerState)}
          title={pickerState.title}
          targetDescription={pickerState.targetDescription}
          bundle={bundle}
          thumbnails={thumbnails}
          currentPath={pickerState.currentPath}
          mode={pickerState.mode}
          filterHint={pickerState.filterHint}
          allowUploadPng={pickerState.kind === 'base'}
          allowClear={Boolean(pickerState.currentPath)}
          onSelect={(selectedPath) => {
            if (pickerState.kind === 'base' && pickerState.internalPath) {
              handleRemapChange(pickerState.internalPath, selectedPath);
            } else if (pickerState.kind === 'variant' && pickerState.variantField) {
              const targetScope =
                pickerState.variantScope && pickerState.variantScope !== 'shared'
                  ? pickerState.variantScope
                  : detectVariantScopeFromPath(selectedPath);
              handleVariantFolderChange(pickerState.variantField, selectedPath, targetScope);
            } else if (pickerState.kind === 'custom') {
              setCustomSourcePath(selectedPath);
              if (!customLabel.trim()) {
                setCustomLabel(selectedPath.split('/').pop() || selectedPath);
              }
            }
          }}
          onUploadPng={
            pickerState.kind === 'base' && pickerState.internalPath
              ? (file) =>
                  handleUploadPngToSlot(
                    pickerState.internalPath!,
                    pickerState.defaultRawPath || pickerState.internalPath!,
                    file
                  )
              : undefined
          }
          onClear={() => {
            if (pickerState.kind === 'base' && pickerState.internalPath) {
              handleRemapChange(pickerState.internalPath, '');
            } else if (pickerState.kind === 'variant' && pickerState.variantField) {
              handleVariantFolderChange(
                pickerState.variantField,
                '',
                pickerState.variantScope ?? 'shared'
              );
            } else if (pickerState.kind === 'custom') {
              setCustomSourcePath('');
            }
          }}
          onClose={() => setPickerState(null)}
        />
      )}

      <PsdSelectiveImportModal
        open={selectivePsdModal.open}
        mode={selectivePsdModal.mode}
        inspected={selectivePsdModal.inspected}
        targetFolder={selectivePsdModal.targetFolder}
        availableFolders={allTreeFolderPaths}
        replaceTarget={
          selectivePsdModal.mode === 'replace' &&
          selectivePsdModal.replacePath &&
          bundle.rawLayers[selectivePsdModal.replacePath]
            ? {
                path: selectivePsdModal.replacePath,
                name: bundle.rawLayers[selectivePsdModal.replacePath].name,
                w: bundle.rawLayers[selectivePsdModal.replacePath].w,
                h: bundle.rawLayers[selectivePsdModal.replacePath].h,
                thumbUrl: thumbnails[selectivePsdModal.replacePath],
              }
            : null
        }
        onClose={() => setSelectivePsdModal({ open: false, mode: 'import', inspected: null })}
        onConfirmImport={handleConfirmSelectiveImport}
        onConfirmReplace={handleConfirmSelectiveReplace}
      />
    </div>
  );
}
