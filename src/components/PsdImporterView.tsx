import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Contrast,
  Copy,
  Download,
  Eye,
  FileImage,
  FileUp,
  FlipHorizontal2,
  Folder,
  FolderOpen,
  Layers,
  Pencil,
  Plus,
  Save,
  Search,
  Share2,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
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
  applyRawPathRename,
  applySilhouetteFilterToCanvas,
  downloadNormalizedPsd,
  evaluatePsdStandardAudit,
  evaluateStrictOfficialPath,
  findMirrorPairSlot,
  findSharedTargetSlot,
} from '../rig/psdStandardTools';
import { downloadOfficialPsdTemplate } from '../rig/psdTemplateGenerator';
import {
  buildPsdTreeFromRawLayers,
  buildThumbnailsMap,
  collectAssignedRawPaths,
  evaluateCharacterReadiness,
  importPsdFile,
  rebuildBundleWithDefinition,
  type PsdImportMode,
  type PsdImportResult,
  type PsdTreeNode,
} from '../rig/psdImporter';
import { paintRigStage } from '../rig/renderer';
import {
  autoComputePivotsForView,
  autoComputePivotsFromNodes,
  buildRigBundleFromRaw,
  createEmptyPngRigBundle,
  getCanonicalSlots,
} from '../rig/rigLoader';
import { hasNodeTriplet } from '../rig/slotMapping';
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

type CenterTab = 'base' | 'variants' | 'custom';

const FILTER_CATEGORIES = [
  'Todas',
  'Vista 3/4',
  'Vista Frontal (0)',
  'Vista Perfil 90° (Opcional)',
  'Vista Espalda 3/4 (Opcional)',
  'Vista Espalda 0 (Opcional)',
  'Cuerpo Compartido (Shared)',
  'Brazos, Manos y Reacciones',
] as const;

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

function inferCanonicalSlotFilterHint(defaultRawPath: string, label: string): LayerPickerFilterHint {
  const parsed = parseLayerNomenclature(defaultRawPath);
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
  const pendingSlotRef = useRef<{ internalPath: string; defaultRawPath: string } | null>(null);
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

  const [centerTab, setCenterTab] = useState<CenterTab>('base');
  const [slotSearch, setSlotSearch] = useState('');
  const [filterCat, setFilterCat] = useState<string>('Todas');
  const [showAnchors, setShowAnchors] = useState(false);
  const [showBlueprint, setShowBlueprint] = useState(!bundle);
  const [copiedTree, setCopiedTree] = useState(false);

  // Tree state
  const [treeSearch, setTreeSearch] = useState('');
  const [treeOnlyUnassigned, setTreeOnlyUnassigned] = useState(false);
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

  useEffect(() => {
    setCharacterNameInput(bundle?.rigDefinition.name || 'Nuevo Personaje');
    if (!bundle) {
      setImportMode('new_character');
      setShowBlueprint(true);
    }
  }, [bundle?.rigDefinition.id, bundle?.rigDefinition.name, bundle]);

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
    if (lastImport && lastImport.rawLayers === bundle.rawLayers && lastImport.tree.length > 0) {
      return lastImport.tree;
    }
    return buildPsdTreeFromRawLayers(bundle.rawLayers, thumbnails);
  }, [lastImport, bundle, thumbnails]);

  const rawPaths = useMemo(
    () => (bundle ? Object.keys(bundle.rawLayers).sort((a, b) => a.localeCompare(b)) : []),
    [bundle]
  );

  const nestedBrowWarnings = useMemo<string[]>(() => {
    if (!bundle) return [];
    const vf = bundle.rigDefinition.variantFolders;
    const paths = new Set<string>();
    const eyeFolders = [vf.eyesLeftFolder, vf.eyesRightFolder].filter(
      (f): f is string => Boolean(f)
    );
    for (const rp of Object.keys(bundle.rawLayers)) {
      const segs = rp.toLowerCase().split('/');
      const hasBrowLeaf = segs.some(
        (s) => s === 'brow' || s === 'brows' || s === 'eyebrow' || s === 'eyebrows' || s === 'ceja' || s === 'cejas'
      );
      if (!hasBrowLeaf) continue;
      const underAssignedEye =
        (vf.eyesLeftFolder &&
          detectNestedBrowInEyesWarning(bundle.rawLayers, vf.eyesLeftFolder) &&
          rp.startsWith(`${vf.eyesLeftFolder}/`)) ||
        (vf.eyesRightFolder &&
          detectNestedBrowInEyesWarning(bundle.rawLayers, vf.eyesRightFolder) &&
          rp.startsWith(`${vf.eyesRightFolder}/`));
      const underEyeSeg = segs
        .slice(0, -1)
        .some((s) => s === 'eye' || s === 'eyes' || s === 'eye-left' || s === 'eye-right' || s === 'ojo' || s === 'ojos');
      if (underAssignedEye || underEyeSeg || eyeFolders.some((ef) => rp.startsWith(`${ef}/`))) {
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

  const readiness = useMemo(
    () => (bundle ? evaluateCharacterReadiness(bundle) : null),
    [bundle]
  );

  const filteredSlots = useMemo(() => {
    if (!bundle) return [];
    const q = slotSearch.trim().toLowerCase();
    return canonicalSlots.filter((s) => {
      if (filterCat !== 'Todas' && s.category !== filterCat) return false;
      if (!q) return true;
      const mapped = bundle.slotMap[s.internalPath] || '';
      return (
        s.label.toLowerCase().includes(q) ||
        s.internalPath.toLowerCase().includes(q) ||
        mapped.toLowerCase().includes(q)
      );
    });
  }, [canonicalSlots, filterCat, slotSearch, bundle]);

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
    () => (bundle ? evaluatePsdStandardAudit(bundle) : null),
    [bundle]
  );

  const handleApplyNodeRename = (oldPath: string, newPath: string, isFolder: boolean) => {
    if (!bundle) return;
    const clean = newPath.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (!clean || clean === oldPath) {
      setRenameDraft(null);
      return;
    }
    const nextBundle = applyRawPathRename(bundle, oldPath, clean, isFolder);
    onUpdateBundleAndDef(nextBundle);
    setRenameCount((c) => c + 1);
    setRenameDraft(null);
    setSelectedTreeNode({
      type: isFolder ? 'folder' : 'layer',
      path: clean,
      name: clean.split('/').pop() || clean,
    });
    setPsdStandardNotice(`Renombrado a "${clean}". Puedes descargar el .PSD normalizado cuando termines.`);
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
    onUpdateBundleAndDef(rebuilt);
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
    setCenterTab('base');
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
      onUpdateBundleAndDef(rebuilt);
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
    folderPath: string
  ) => {
    if (!bundle) return;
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

  const handleQuickCreateCustomFromLayer = (rawPath: string) => {
    if (!bundle) return;
    const layer = bundle.rawLayers[rawPath];
    if (!layer) return;
    setCenterTab('custom');
    setCustomSourceKind('layer');
    setCustomSourcePath(rawPath);
    setCustomLabel(layer.name);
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
    if (node.type === 'layer') {
      if (treeOnlyUnassigned && assignedRawPathSet.has(node.path)) return null;
      if (q && !node.path.toLowerCase().includes(q) && !node.name.toLowerCase().includes(q)) {
        return null;
      }
      return node;
    }
    const children = (node.children || [])
      .map(filterTreeNode)
      .filter((c): c is PsdTreeNode => c !== null);
    if (children.length === 0) return null;
    return { ...node, children };
  };

  const visibleTree = useMemo(
    () =>
      tree
        .map(filterTreeNode)
        .filter((n): n is PsdTreeNode => n !== null),
    [tree, treeSearch, treeOnlyUnassigned, assignedRawPathSet]
  );

  const renderTreeNodes = (nodes: PsdTreeNode[], depth = 0) =>
    nodes.map((node) => {
      const isSelected =
        selectedTreeNode?.path === node.path && selectedTreeNode?.type === node.type;
      if (node.type === 'folder') {
        const isOpen =
          expandedFolders[node.path] !== undefined
            ? expandedFolders[node.path]
            : depth < 2 || Boolean(treeSearch);
        return (
          <div key={node.id}>
            <div
              onClick={() => {
                setSelectedTreeNode({ type: 'folder', path: node.path, name: node.name });
                setExpandedFolders((prev) => ({ ...prev, [node.path]: !isOpen }));
              }}
              style={{ paddingLeft: `${depth * 12 + 8}px` }}
              className={`flex items-center gap-1.5 py-1.5 pr-2 text-xs rounded-md cursor-pointer select-none transition-colors ${
                isSelected
                  ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                  : 'text-md-on-surface hover:bg-md-surface-container'
              }`}
            >
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-md-on-surface-variant shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-md-on-surface-variant shrink-0" />
              )}
              {isOpen ? (
                <FolderOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <span className="truncate font-medium">{node.name}</span>
              <span className="ml-auto text-[10px] font-mono tabular-nums text-md-on-surface-variant">
                {node.children?.length || 0}
              </span>
            </div>
            {isOpen && node.children && <div>{renderTreeNodes(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const assigned = assignedRawPathSet.has(node.path);
      const parsedTokens = node.parsedTokens || parseLayerNomenclature(node.path);
      const tokenSummary = formatParsedTokensLabel(parsedTokens);
      return (
        <div
          key={node.id}
          onClick={() => setSelectedTreeNode({ type: 'layer', path: node.path, name: node.name })}
          style={{ paddingLeft: `${depth * 12 + 10}px` }}
          className={`flex items-center gap-2 py-1 pr-2 text-xs rounded-md cursor-pointer transition-colors ${
            isSelected
              ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
              : 'text-md-on-surface hover:bg-md-surface-container'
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
            <div className="truncate text-[11px] font-medium text-md-on-surface">{node.name}</div>
            <div className="text-[10px] font-mono tabular-nums text-md-on-surface-variant truncate">
              {node.w}×{node.h}px
              {tokenSummary ? ` · ${tokenSummary}` : ''}
            </div>
          </div>
          <span
            title={assigned ? 'Capa asignada al rig' : 'Sin asignar'}
            className={`w-2 h-2 rounded-full shrink-0 ${
              assigned ? 'bg-emerald-500' : 'bg-md-outline-variant'
            }`}
          />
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
          <div className="space-y-1">
            <div className="font-medium">
              Aviso de estructura: se detectaron cejas (Brow) dentro de carpetas de Ojos ({nestedBrowWarnings.length})
            </div>
            <div className="text-[11px] opacity-85">
              Según la guía estándar de rigs, coloca <span className="font-mono">Brow-Left</span> / <span className="font-mono">Brow-Right</span> como carpetas hermanas fuera de <span className="font-mono">Eyes</span>. Ejemplo detectado: <span className="font-mono">{nestedBrowWarnings[0]}</span>
            </div>
          </div>
        </div>
      )}

      {bundle.capabilities.importWarnings && bundle.capabilities.importWarnings.length > 0 && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-500/12 border border-amber-600/35 dark:border-amber-500/35 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-medium">
              Advertencias de importación ({bundle.capabilities.importWarnings.length})
            </div>
            <ul className="space-y-0.5 text-[11px] opacity-90 list-disc pl-4">
              {bundle.capabilities.importWarnings.map((w) => (
                <li key={`${w.code}:${w.view}`}>
                  <span className="font-medium">{HEAD_ANGLE_LABELS[w.view]}:</span> {w.message}
                </li>
              ))}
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
        {/* LEFT COLUMN: PSD Tree with Thumbnails */}
        <div className="order-3 lg:order-1 lg:col-span-3 bg-md-surface-low border border-md-outline-variant rounded-xl flex flex-col max-h-[420px] lg:max-h-[780px]">
          <div className="p-3 border-b border-md-outline-variant space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-md-on-surface">
                Árbol de Capas ({rawPaths.length})
              </span>
              <span className="text-[11px] font-mono tabular-nums text-md-on-surface-variant">
                {unassignedRawPaths.length} libres
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-md-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={treeSearch}
                onChange={(e) => setTreeSearch(e.target.value)}
                placeholder="Filtrar carpetas o capas..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTreeOnlyUnassigned((v) => !v)}
                  className={`px-2 py-1 rounded border transition-colors cursor-pointer ${
                    treeOnlyUnassigned
                      ? 'border-amber-600/45 dark:border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface'
                  }`}
                >
                  {treeOnlyUnassigned ? 'Mostrando solo sin asignar' : 'Solo sin asignar'}
                </button>
                <InfoTip
                  title="Capas sin asignar"
                  text="Muestra únicamente las capas o carpetas del PSD que todavía no están vinculadas a ninguna parte base, variante ni Custom Rig Slot."
                />
              </div>
              {selectedTreeNode && (
                <span className="text-md-primary truncate max-w-[130px]" title={selectedTreeNode.path}>
                  Sel: {selectedTreeNode.name}
                </span>
              )}
            </div>
            <LayerLegendStrip variant="psd" className="pt-0.5 border-t border-md-outline-variant/70" />
          </div>

          {selectedTreeNode && bundle && (
            <div className="px-2.5 py-2 border-t border-md-outline-variant bg-md-surface-lowest space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="font-mono text-md-on-surface truncate" title={selectedTreeNode.path}>
                  {selectedTreeNode.type === 'folder' ? 'Carpeta' : 'Capa'}: {selectedTreeNode.path}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setRenameDraft({
                      path: selectedTreeNode.path,
                      isFolder: selectedTreeNode.type === 'folder',
                      value: selectedTreeNode.path,
                    })
                  }
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-md-outline-variant text-md-primary hover:bg-md-surface-container cursor-pointer shrink-0"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  Renombrar
                </button>
              </div>
              {renameDraft && renameDraft.path === selectedTreeNode.path ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={renameDraft.value}
                    onChange={(e) => setRenameDraft({ ...renameDraft, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleApplyNodeRename(renameDraft.path, renameDraft.value, renameDraft.isFolder);
                      } else if (e.key === 'Escape') {
                        setRenameDraft(null);
                      }
                    }}
                    className="flex-1 min-w-0 px-2 py-1 text-[10px] font-mono bg-md-surface-low border border-md-primary rounded text-md-on-surface focus:outline-none"
                    placeholder="Shared/... o View-Front/..."
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyNodeRename(renameDraft.path, renameDraft.value, renameDraft.isFolder)
                    }
                    className="px-2 py-1 text-[10px] rounded bg-md-primary text-md-on-primary cursor-pointer shrink-0"
                  >
                    OK
                  </button>
                </div>
              ) : (() => {
                const check = evaluateStrictOfficialPath(selectedTreeNode.path);
                if (check.ok || !check.suggestedPath) return null;
                return (
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyNodeRename(
                        selectedTreeNode.path,
                        check.suggestedPath!,
                        selectedTreeNode.type === 'folder'
                      )
                    }
                    className="w-full text-left px-2 py-1 rounded border border-amber-600/35 bg-amber-500/12 text-[10px] font-mono text-amber-800 dark:text-amber-300 hover:brightness-95 cursor-pointer truncate"
                    title={`Aplicar ruta oficial: ${check.suggestedPath}`}
                  >
                    Corregir a: {check.suggestedPath}
                  </button>
                );
              })()}
              {renameCount > 0 && (
                <button
                  type="button"
                  onClick={() => downloadNormalizedPsd(bundle)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded border border-md-primary/50 bg-md-secondary-container text-md-on-secondary-container text-[10px] font-medium hover:brightness-95 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  Descargar .PSD normalizado ({renameCount} cambio{renameCount === 1 ? '' : 's'})
                </button>
              )}
            </div>
          )}

          {psdStandardNotice && (
            <div className="px-2.5 py-1.5 border-t border-emerald-600/30 bg-emerald-500/10 text-[10px] text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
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

          <div className="p-2 overflow-y-auto studio-scroll flex-1 space-y-0.5">
            {visibleTree.length > 0 ? (
              renderTreeNodes(visibleTree)
            ) : (
              <div className="py-8 text-center text-xs text-md-on-surface-variant">
                No hay capas que coincidan con el filtro.
              </div>
            )}
          </div>
        </div>

        {/* CENTER COLUMN: Readiness + Base Slots / Variant Folders / Custom Slots */}
        <div className="order-2 lg:order-2 lg:col-span-5 space-y-4">
          {/* Minimum Viable Rig Readiness Strip */}
          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-sm ${
                    effectiveReadiness.mvpReady ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span className="text-xs font-semibold text-md-on-surface">
                  Mínimo Viable para Animar
                </span>
                <InfoTip
                  title="Mínimo Viable para Animar"
                  text="Checklist de piezas indispensables (cabeza, ojos, boca y torso) para poder animar el personaje. Lo faltante no bloquea el montaje y se omite automáticamente."
                />
              </div>
              <span
                className={`text-[11px] font-medium ${
                  effectiveReadiness.mvpReady ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {effectiveReadiness.mvpReady ? 'Listo para animar' : 'Faltan piezas base'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {effectiveReadiness.mvpChecks.map((chk) => (
                <div
                  key={chk.id}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] border ${
                    chk.ok
                      ? 'border-emerald-600/30 dark:border-emerald-500/25 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                      : 'border-amber-600/30 dark:border-amber-500/25 bg-amber-500/12 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {chk.ok ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <span className="truncate">{chk.label}</span>
                </div>
              ))}
            </div>

            {effectiveReadiness.missingParts.length > 0 && (() => {
              const essentials = effectiveReadiness.missingParts.filter((m) => m.category === 'essential');
              const recommended = effectiveReadiness.missingParts.filter((m) => m.category === 'recommended');
              return (
                <div className="pt-2.5 border-t border-md-outline-variant space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-md-on-surface">
                      Partes clave faltantes ({effectiveReadiness.missingParts.length})
                    </span>
                    <span className="text-md-on-surface-variant">
                      Se omiten automáticamente al animar
                    </span>
                  </div>
                  {essentials.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-red-700 dark:text-red-300/90 font-medium">
                        Esenciales ({essentials.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                        {essentials.map((m) => (
                          <div
                            key={m.id}
                            title={m.detail}
                            className="flex items-start gap-1.5 px-2 py-1 rounded text-[11px] border border-red-600/30 dark:border-red-500/25 bg-red-500/12 text-red-800 dark:text-red-200"
                          >
                            <AlertTriangle className="w-3 h-3 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                            <span className="leading-snug">{m.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {recommended.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-amber-700 dark:text-amber-300/80 font-medium">
                        Recomendadas / Presets ({recommended.length})
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {recommended.map((m) => (
                          <span
                            key={m.id}
                            title={m.detail}
                            className="px-2 py-0.5 rounded text-[11px] border border-md-outline-variant bg-md-surface-lowest text-md-on-surface"
                          >
                            {m.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {(() => {
              const armAudits = auditStandardArmIntents(bundle.capabilities);
              const anyMissing = armAudits.some((a) => a.missing.length > 0);
              const anyArmPose =
                bundle.capabilities.armPosesRight.length > 0 ||
                bundle.capabilities.armPosesLeft.length > 0;
              if (!anyArmPose) return null;
              return (
                <div className="pt-2.5 border-t border-md-outline-variant space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-medium text-md-on-surface">
                      Intenciones estándar de brazo
                      <InfoTip
                        title="Intenciones estándar de brazo"
                        text="Mapea poses de brazo por su rol (Reposo, Señalar, Pensar, Sorpresa) para que las escenas funcionen en cualquier personaje sin depender del nombre exacto en Photoshop."
                      />
                    </span>
                    <span className="text-[10px] text-md-on-surface-variant">
                      {anyMissing
                        ? 'Opcional · los gestos usan respaldo automático'
                        : 'Set completo detectado'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {armAudits.map((audit) => (
                      <div
                        key={audit.side}
                        className="px-2 py-1.5 rounded border border-md-outline-variant bg-md-surface-lowest space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] text-md-on-surface-variant">
                          <span className="font-medium text-md-on-surface">
                            {audit.side === 'Right' ? 'Brazo Derecho' : 'Brazo Izquierdo'}
                          </span>
                          <span>
                            {audit.present.length}/4 estándar
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {audit.present.map((intent) => (
                            <span
                              key={intent}
                              className="px-1.5 py-0.5 rounded text-[10px] border border-emerald-600/30 dark:border-emerald-500/30 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200"
                            >
                              {ARM_INTENT_LABELS[intent]}
                            </span>
                          ))}
                          {audit.missing.map((intent) => (
                            <span
                              key={intent}
                              title={`Falta intención «${ARM_INTENT_LABELS[intent]}» (no bloqueante): si un gesto la pide, usará respaldo automático.`}
                              className="px-1.5 py-0.5 rounded text-[10px] border border-amber-600/30 dark:border-amber-500/30 bg-amber-500/12 text-amber-800 dark:text-amber-200/90"
                            >
                              Falta: {ARM_INTENT_LABELS[intent]}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {bundle.rigDefinition.rigMode === 'flexible_standard' && (
              <details className="pt-2 border-t border-md-outline-variant group">
                <summary className="text-[11px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer select-none inline-flex items-center gap-1">
                  <ChevronRight className="w-3 h-3 transition-transform group-open:rotate-90" />
                  Opciones avanzadas de montaje
                </summary>
                <div className="mt-2 p-2.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant">
                  <label className="flex items-start gap-2 text-[11px] text-md-on-surface cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(bundle.rigDefinition.disableFrontalAutoMirror)}
                      onChange={(e) =>
                        applyDefinitionUpdate({
                          ...bundle.rigDefinition,
                          disableFrontalAutoMirror: e.target.checked,
                        })
                      }
                      className="mt-0.5 accent-md-primary"
                    />
                    <span>
                      <span className="font-medium">Personaje asimétrico</span>
                      <span className="block text-[10px] text-md-on-surface-variant">
                        Desactiva el espejado automático Left ↔ Right en vista Frontal (ojos, cejas, orejas, brazos y manos).
                      </span>
                    </span>
                  </label>
                </div>
              </details>
            )}
          </div>

          {/* Center Tabs Container */}
          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl overflow-hidden">
            <div className="grid grid-cols-3 border-b border-md-outline-variant bg-md-surface-lowest">
              {(
                [
                  ['base', 'Partes Base'],
                  ['variants', 'Variantes'],
                  ['custom', `Custom (${bundle.rigDefinition.customSlots.length})`],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCenterTab(id)}
                  className={`px-1.5 sm:px-3 py-2.5 text-[11px] sm:text-xs font-medium border-b-2 transition-colors cursor-pointer truncate ${
                    centerTab === id
                      ? 'border-md-primary text-md-on-surface bg-md-surface-low'
                      : 'border-transparent text-md-on-surface-variant hover:text-md-on-surface'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {/* TAB 1: BASE STRUCTURAL SLOTS */}
            {centerTab === 'base' && (
              <div className="p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    value={filterCat}
                    onChange={(e) => setFilterCat(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                  >
                    {FILTER_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2">
                    <div className="relative w-44">
                      <Search className="w-3.5 h-3.5 text-md-on-surface-variant absolute left-2 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={slotSearch}
                        onChange={(e) => setSlotSearch(e.target.value)}
                        placeholder="Buscar slot..."
                        className="w-full pl-7 pr-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAnchors((v) => !v)}
                      className={`flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border cursor-pointer transition-colors ${
                        showAnchors
                          ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                          : 'border-md-outline-variant text-md-on-surface-variant hover:bg-md-surface-container hover:text-md-on-surface'
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      Anclajes
                    </button>
                  </div>
                </div>

                {/* Collapsible View Anchors & Pivots */}
                {showAnchors && (
                  <div className="p-3 rounded-lg bg-md-surface-lowest border border-md-outline-variant space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-md-on-surface">
                        Anclajes por Vista &amp; Pivotes del Personaje
                        <InfoTip
                          title="Anclajes y Pivotes"
                          text="Ajustan el eje de rotación de cabeza, cuello y suelo, más los desplazamientos base en 3/4. Puedes calcularlos automáticamente desde los píxeles del PSD."
                        />
                      </span>
                      <button
                        type="button"
                        onClick={handleAutoComputePivots}
                        className="flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-md-secondary-container border border-md-primary/40 text-md-on-secondary-container hover:brightness-95 dark:hover:brightness-110 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        Auto-calcular desde capas
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      {(
                        [
                          ['centerOffsetX', 'Offset Centro X'],
                          ['q3MouthOffsetX', 'Boca 3/4 X'],
                          ['q3NearEyeOffsetX', 'Ojo Cercano 3/4 X'],
                          ['q3FarEarOffsetX', 'Oreja Lejana 3/4 X'],
                        ] as const
                      ).map(([field, lbl]) => (
                        <label key={field} className="space-y-1">
                          <span className="text-md-on-surface-variant block">{lbl}</span>
                          <input
                            type="number"
                            value={bundle.rigDefinition.viewAnchors[field]}
                            onChange={(e) => {
                              const val = Number(e.target.value) || 0;
                              applyDefinitionUpdate({
                                ...bundle.rigDefinition,
                                viewAnchors: {
                                  ...bundle.rigDefinition.viewAnchors,
                                  [field]: val,
                                },
                              });
                            }}
                            className="w-full px-2 py-1 font-mono tabular-nums bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                          />
                        </label>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      {(
                        [
                          ['headPivot', 'Pivote Cabeza'],
                          ['neckPivot', 'Pivote Cuello'],
                          ['bodySquashPivot', 'Pivote Pies/Suelo'],
                        ] as const
                      ).map(([field, lbl]) => (
                        <div key={field} className="space-y-1">
                          <span className="text-md-on-surface-variant block">{lbl} (X, Y)</span>
                          <div className="flex gap-1">
                            <input
                              type="number"
                              value={bundle.rigDefinition[field].x}
                              onChange={(e) =>
                                applyDefinitionUpdate({
                                  ...bundle.rigDefinition,
                                  [field]: {
                                    ...bundle.rigDefinition[field],
                                    x: Number(e.target.value) || 0,
                                  },
                                })
                              }
                              className="w-1/2 px-1.5 py-1 font-mono tabular-nums bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                            />
                            <input
                              type="number"
                              value={bundle.rigDefinition[field].y}
                              onChange={(e) =>
                                applyDefinitionUpdate({
                                  ...bundle.rigDefinition,
                                  [field]: {
                                    ...bundle.rigDefinition[field],
                                    y: Number(e.target.value) || 0,
                                  },
                                })
                              }
                              className="w-1/2 px-1.5 py-1 font-mono tabular-nums bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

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
                <div className="max-h-[540px] overflow-y-auto studio-scroll divide-y divide-md-outline-variant/70 border border-md-outline-variant rounded-lg">
                  {filteredSlots.map((slot) => {
                    const mapped =
                      bundle.slotMap[slot.internalPath] ||
                      (slot.internalPath.startsWith('Body/')
                        ? bundle.slotMap[`Frt/${slot.internalPath}`] || bundle.slotMap[`Aren/${slot.internalPath}`]
                        : '') ||
                      '';
                    const layerMeta = mapped ? bundle.rawLayers[mapped] : undefined;
                    const thumb = mapped ? thumbnails[mapped] : undefined;
                    const resolvedNode =
                      bundle.nodes[slot.internalPath] ||
                      (slot.internalPath.startsWith('Body/')
                        ? bundle.nodes[`Frt/${slot.internalPath}`] ||
                          bundle.nodes[`Aren/${slot.internalPath}`] ||
                          bundle.nodes[`Prof/${slot.internalPath}`]
                        : undefined);
                    const isMirrored = resolvedNode?.provenance === 'mirrored';
                    return (
                      <div key={slot.internalPath} className="p-2.5 space-y-1.5 hover:bg-md-surface-container/50">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 rounded bg-md-surface-lowest border border-md-outline-variant flex items-center justify-center overflow-hidden shrink-0">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={slot.label}
                                  className="max-w-full max-h-full object-contain"
                                />
                              ) : (
                                <FileImage className="w-3.5 h-3.5 text-md-on-surface-variant" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-md-on-surface truncate">
                                {slot.label}
                              </div>
                              <div className="text-[10px] font-mono text-md-on-surface-variant truncate">
                                {slot.defaultRawPath}
                                {isMirrored ? ' · Espejada simétricamente' : ''}
                              </div>
                            </div>
                          </div>

                          <span className="text-[11px] font-mono tabular-nums text-md-on-surface-variant shrink-0">
                            {layerMeta
                              ? `${layerMeta.w}×${layerMeta.h}`
                              : isMirrored
                                ? 'Auto-Espejo'
                                : slot.optional
                                  ? 'Opcional'
                                  : 'Vacío'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPickerState({
                                kind: 'base',
                                title: slot.label,
                                targetDescription: `Reemplazará: ${slot.label} (${slot.defaultRawPath})`,
                                currentPath: mapped,
                                mode: 'layer',
                                filterHint: inferCanonicalSlotFilterHint(slot.defaultRawPath, slot.label),
                                internalPath: slot.internalPath,
                                defaultRawPath: slot.defaultRawPath,
                              })
                            }
                            className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1 text-[11px] font-mono bg-md-surface-lowest hover:bg-md-surface-container border border-md-outline-variant rounded text-md-on-surface cursor-pointer text-left"
                          >
                            <span className="truncate">
                              {mapped || '-- Elegir capa del PSD o PNG --'}
                            </span>
                            <span className="text-[10px] text-md-primary font-sans shrink-0">
                              Elegir
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleTriggerSlotPngUpload(slot.internalPath, slot.defaultRawPath)}
                            title="Subir una imagen PNG/WebP a tamaño de lienzo directamente a este slot"
                            className="flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-md-surface-lowest border border-md-outline-variant text-md-on-surface hover:bg-md-surface-container cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            <Upload className="w-3 h-3" />
                            PNG
                          </button>

                          {mapped && findMirrorPairSlot(slot.internalPath) && (
                            <button
                              type="button"
                              onClick={() => handleMirrorSlotToPair(slot.internalPath, mapped)}
                              title={`Espejar/copiar esta capa al lado opuesto (${findMirrorPairSlot(slot.internalPath)})`}
                              className="p-1 rounded bg-md-surface-lowest border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container cursor-pointer shrink-0"
                            >
                              <FlipHorizontal2 className="w-3 h-3" />
                            </button>
                          )}

                          {mapped && findSharedTargetSlot(slot.internalPath) && (
                            <button
                              type="button"
                              onClick={() => handleShareSlotAcrossViews(slot.internalPath, mapped)}
                              title={`Compartir esta pieza entre vistas (${findSharedTargetSlot(slot.internalPath)})`}
                              className="p-1 rounded bg-md-surface-lowest border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container cursor-pointer shrink-0"
                            >
                              <Share2 className="w-3 h-3" />
                            </button>
                          )}

                          {selectedTreeNode?.type === 'layer' && (
                            <button
                              type="button"
                              onClick={() => handleRemapChange(slot.internalPath, selectedTreeNode.path)}
                              title={`Asignar "${selectedTreeNode.name}" del árbol`}
                              className="px-2 py-1 text-[11px] rounded bg-md-secondary-container border border-md-primary/40 text-md-on-secondary-container hover:brightness-95 dark:hover:brightness-110 cursor-pointer shrink-0"
                            >
                              Usar sel.
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2: VARIANT FOLDERS + THUMBNAIL STRIPS */}
            {centerTab === 'variants' && (
              <div className="p-3 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <p className="text-[11px] text-md-on-surface-variant">
                    Asigna la carpeta padre de cada categoría. Sus subcapas se detectan automáticamente con vista previa de miniaturas.
                  </p>
                  <button
                    type="button"
                    onClick={handleAutoDetectVariants}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 border border-md-primary/40 text-md-on-secondary-container cursor-pointer shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Auto-detectar
                  </button>
                </div>

                {(() => {
                  const sidelessReport = autoDetectVariantFoldersByView(bundle.rawLayers, {
                    rawLayers: bundle.rawLayers,
                    canvasWidth: bundle.canvasWidth,
                  });
                  if (sidelessReport.inferredSideNotes.length === 0) return null;
                  return (
                    <div className="p-2.5 rounded-lg bg-md-tertiary-container/40 border border-md-tertiary/40 space-y-1">
                      <p className="text-[11px] font-medium text-md-on-surface">
                        Carpetas sin lado explícito detectadas automáticamente
                      </p>
                      <ul className="space-y-0.5 text-[10.5px] text-md-on-surface-variant list-disc pl-4">
                        {sidelessReport.inferredSideNotes.map((note, idx) => (
                          <li key={idx}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })()}

                <div className="max-h-[580px] overflow-y-auto studio-scroll space-y-3 pr-0.5">
                  {VARIANT_CARDS.map((card) => {
                    const folderPath = bundle.rigDefinition.variantFolders[card.field] || '';
                    const mouthItems =
                      folderPath && card.kind === 'mouth'
                        ? scanMouthFolder(bundle.rawLayers, folderPath)
                        : [];
                    const eyeItems =
                      folderPath && card.kind === 'eye'
                        ? scanEyeFolder(bundle.rawLayers, folderPath)
                        : [];
                    const simpleItems =
                      folderPath && card.kind === 'simple'
                        ? scanSimpleFolder(bundle.rawLayers, folderPath)
                        : [];

                    const count =
                      card.kind === 'mouth'
                        ? mouthItems.length
                        : card.kind === 'eye'
                          ? eyeItems.length
                          : simpleItems.length;

                    return (
                      <div
                        key={card.field}
                        className="p-3 rounded-lg bg-md-surface-lowest border border-md-outline-variant space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-md-on-surface">{card.title}</div>
                            <div className="text-[11px] text-md-on-surface-variant">{card.subtitle}</div>
                          </div>
                          <span
                            className={`text-[11px] font-mono tabular-nums shrink-0 ${
                              count > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-md-on-surface-variant'
                            }`}
                          >
                            {count} var.
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPickerState({
                                kind: 'variant',
                                title: card.title,
                                targetDescription: `Carpeta de variantes: ${card.title}`,
                                currentPath: folderPath,
                                mode: 'folder',
                                filterHint: inferVariantFilterHint(card.field, card.title),
                                variantField: card.field,
                              })
                            }
                            className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-mono bg-md-surface-low hover:bg-md-surface-container border border-md-outline-variant rounded text-md-on-surface cursor-pointer text-left"
                          >
                            <span className="truncate">
                              {folderPath || '-- Elegir carpeta del PSD --'}
                            </span>
                            <span className="text-[10px] text-md-primary font-sans shrink-0">
                              Elegir
                            </span>
                          </button>

                          {selectedTreeNode?.type === 'folder' && (
                            <button
                              type="button"
                              onClick={() => handleVariantFolderChange(card.field, selectedTreeNode.path)}
                              className="px-2.5 py-1.5 text-[11px] rounded bg-md-secondary-container border border-md-primary/40 text-md-on-secondary-container hover:brightness-95 dark:hover:brightness-110 cursor-pointer shrink-0 whitespace-nowrap"
                            >
                              Usar carpeta sel.
                            </button>
                          )}
                        </div>

                        {/* Thumbnail Strip */}
                        {count > 0 && (
                          <div className="flex gap-1.5 overflow-x-auto pb-1 studio-scroll pt-1">
                            {card.kind === 'mouth' &&
                              mouthItems.slice(0, 32).map((item) => (
                                <div
                                  key={item.rawPath}
                                  className="w-16 shrink-0 rounded bg-md-surface-low border border-md-outline-variant p-1 flex flex-col items-center gap-1"
                                  title={item.label}
                                >
                                  <div className="w-12 h-10 flex items-center justify-center overflow-hidden">
                                    {thumbnails[item.rawPath] ? (
                                      <img
                                        src={thumbnails[item.rawPath]}
                                        alt={item.label}
                                        className="max-w-full max-h-full object-contain"
                                      />
                                    ) : null}
                                  </div>
                                  <span className="text-[10px] text-md-on-surface truncate w-full text-center font-mono">
                                    {item.label}
                                  </span>
                                </div>
                              ))}

                            {card.kind === 'eye' &&
                              eyeItems.map((item) => (
                                <div
                                  key={item.stateName}
                                  className="w-20 shrink-0 rounded bg-md-surface-low border border-md-outline-variant p-1.5 flex flex-col items-center gap-1"
                                  title={item.stateName}
                                >
                                  <div className="w-14 h-10 flex items-center justify-center overflow-hidden">
                                    {thumbnails[item.previewPath] ? (
                                      <img
                                        src={thumbnails[item.previewPath]}
                                        alt={item.stateName}
                                        className="max-w-full max-h-full object-contain"
                                      />
                                    ) : null}
                                  </div>
                                  <span className="text-[10px] text-md-on-surface truncate w-full text-center font-medium">
                                    {item.stateName}
                                  </span>
                                  <span className="text-[9px] text-md-on-surface-variant font-mono">
                                    {item.isClosed
                                      ? 'Cerrado'
                                      : item.flatPath
                                        ? '1 capa'
                                        : `S/L/P (${item.pupilPaths.length})`}
                                  </span>
                                </div>
                              ))}

                            {card.kind === 'simple' &&
                              simpleItems.slice(0, 24).map((item) => (
                                <div
                                  key={item.rawPath}
                                  className="w-16 shrink-0 rounded bg-md-surface-low border border-md-outline-variant p-1 flex flex-col items-center gap-1"
                                  title={item.label}
                                >
                                  <div className="w-12 h-10 flex items-center justify-center overflow-hidden">
                                    {thumbnails[item.rawPath] ? (
                                      <img
                                        src={thumbnails[item.rawPath]}
                                        alt={item.label}
                                        className="max-w-full max-h-full object-contain"
                                      />
                                    ) : null}
                                  </div>
                                  <span className="text-[10px] text-md-on-surface truncate w-full text-center">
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
              </div>
            )}

            {/* TAB 3: CUSTOM RIG SLOTS BUILDER */}
            {centerTab === 'custom' && (
              <div className="p-3 space-y-4">
                <div className="p-3 rounded-lg bg-md-surface-lowest border border-md-outline-variant space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-md-on-surface">
                      Crear Nuevo Custom Rig Slot
                    </span>
                    {selectedTreeNode && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomSourceKind(selectedTreeNode.type);
                          setCustomSourcePath(selectedTreeNode.path);
                          setCustomLabel(selectedTreeNode.name);
                        }}
                        className="px-2 py-1 text-[11px] rounded bg-md-secondary-container border border-md-primary/40 text-md-on-secondary-container hover:brightness-95 dark:hover:brightness-110 cursor-pointer"
                      >
                        Rellenar con «{selectedTreeNode.name}»
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <label className="space-y-1">
                      <span className="text-[11px] text-md-on-surface-variant block">Nombre del Slot</span>
                      <input
                        type="text"
                        value={customLabel}
                        onChange={(e) => setCustomLabel(e.target.value)}
                        placeholder="Ej. Lentes, Bufanda, Cola, Alas..."
                        className="w-full px-2.5 py-1.5 text-xs bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                      />
                    </label>

                    <div className="space-y-1">
                      <span className="text-[11px] text-md-on-surface-variant block">Origen PSD</span>
                      <div className="flex gap-1.5">
                        <select
                          value={customSourceKind}
                          onChange={(e) => {
                            setCustomSourceKind(e.target.value as 'layer' | 'folder');
                            setCustomSourcePath('');
                          }}
                          className="px-2 py-1.5 text-xs bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                        >
                          <option value="layer">Capa</option>
                          <option value="folder">Carpeta</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setPickerState({
                              kind: 'custom',
                              title:
                                customSourceKind === 'folder'
                                  ? 'Elegir carpeta para Custom Slot'
                                  : 'Elegir capa para Custom Slot',
                              targetDescription: customLabel
                                ? `Destino: Custom Slot «${customLabel}»`
                                : 'Destino: Nuevo Custom Rig Slot',
                              currentPath: customSourcePath,
                              mode: customSourceKind,
                            })
                          }
                          className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-mono bg-md-surface-low hover:bg-md-surface-container border border-md-outline-variant rounded text-md-on-surface cursor-pointer text-left"
                        >
                          <span className="truncate">
                            {customSourcePath || '-- Seleccionar --'}
                          </span>
                          <span className="text-[10px] text-md-primary font-sans shrink-0">
                            Elegir
                          </span>
                        </button>
                      </div>
                    </div>

                    <label className="space-y-1">
                      <span className="text-[11px] text-md-on-surface-variant block">Adjunto al Grupo Padre</span>
                      <select
                        value={customParent}
                        onChange={(e) => {
                          const p = e.target.value as CustomSlotParent;
                          setCustomParent(p);
                          const match = PARENT_OPTIONS.find((o) => o.id === p);
                          if (match) setCustomAxis(match.defaultAxis);
                        }}
                        className="w-full px-2 py-1.5 text-xs bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                      >
                        {PARENT_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="inline-flex items-center gap-1 text-[11px] text-md-on-surface-variant">
                        Profundidad Z
                        <InfoTip
                          title="Profundidad Z inicial"
                          text="Ubicación de dibujo respecto a la pieza padre (más adelante o más atrás). Luego podrás ajustarla vista por vista en Estudio → Orden Z."
                        />
                      </span>
                      <select
                        value={customDepth}
                        onChange={(e) => setCustomDepth(e.target.value as CustomSlotDepth)}
                        className="w-full px-2 py-1.5 text-xs bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                      >
                        {DEPTH_OPTIONS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="inline-flex items-center gap-1 text-[11px] text-md-on-surface-variant">
                        Eje de Pose (−1 / 0 / +1)
                        <InfoTip
                          title="Eje de Pose del Slot"
                          text="Elige si este accesorio o pieza extra se calibra junto con los giros de Cabeza (Yaw/Pitch) o con el giro del Cuerpo."
                        />
                      </span>
                      <select
                        value={customAxis}
                        onChange={(e) => setCustomAxis(e.target.value as 'head' | 'body')}
                        className="w-full px-2 py-1.5 text-xs bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                      >
                        <option value="head">Sigue Cabeza (Yaw / Pitch)</option>
                        <option value="body">Sigue Cuerpo (Body Turn)</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[11px] text-md-on-surface-variant block">Pivote Inicial</span>
                      <select
                        value={customPivot9}
                        onChange={(e) => setCustomPivot9(e.target.value as Pivot9)}
                        className="w-full px-2 py-1.5 text-xs bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                      >
                        <option value="middle-center">Centro</option>
                        <option value="top-center">Superior Centro</option>
                        <option value="bottom-center">Inferior Centro</option>
                        <option value="middle-left">Centro Izquierda</option>
                        <option value="middle-right">Centro Derecha</option>
                      </select>
                    </label>
                  </div>

                  {/* Applicable views */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-[11px] text-md-on-surface-variant">Vistas activas:</span>
                      <button
                        type="button"
                        onClick={() => setCustomViewsMode('all')}
                        className={`px-2 py-0.5 text-[11px] rounded border cursor-pointer ${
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
                        className={`px-2 py-0.5 text-[11px] rounded border cursor-pointer ${
                          customViewsMode === 'subset'
                            ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                            : 'border-md-outline-variant text-md-on-surface-variant'
                        }`}
                      >
                        Elegir vistas
                      </button>
                      {customViewsMode === 'subset' &&
                        VIEW_OPTIONS.map((v) => {
                          const active = customSelectedViews.includes(v.id);
                          return (
                            <label
                              key={v.id}
                              className="inline-flex items-center gap-1 text-[11px] text-md-on-surface cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={active}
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
                          );
                        })}
                    </div>

                    <button
                      type="button"
                      disabled={!customSourcePath}
                      onClick={handleAddCustomSlot}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 disabled:opacity-40 text-md-on-primary cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Añadir Rig Slot
                    </button>
                  </div>
                </div>

                {/* Active Custom Rig Slots */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-md-on-surface">
                    Custom Rig Slots Activos ({bundle.rigDefinition.customSlots.length})
                  </div>
                  {bundle.rigDefinition.customSlots.length === 0 ? (
                    <div className="p-4 rounded-lg border border-md-outline-variant bg-md-surface-lowest text-xs text-md-on-surface-variant text-center">
                      No hay slots personalizados aún. Crea uno arriba o convierte una capa sin asignar abajo para calibrarlo en Estudio.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {bundle.rigDefinition.customSlots.map((cs) => {
                        const thumb = cs.sourcePaths[0] ? thumbnails[cs.sourcePaths[0]] : undefined;
                        return (
                          <div
                            key={cs.id}
                            className="p-2.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded bg-md-surface-low border border-md-outline-variant flex items-center justify-center overflow-hidden shrink-0">
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt={cs.label}
                                    className="max-w-full max-h-full object-contain"
                                  />
                                ) : (
                                  <Layers className="w-4 h-4 text-md-on-surface-variant" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-md-on-surface truncate">
                                  {cs.label}
                                </div>
                                <div className="text-[11px] text-md-on-surface-variant truncate">
                                  Padre: <span className="font-mono text-md-on-surface">{cs.parentSlotId}</span> ·{' '}
                                  {cs.zPosition} ·{' '}
                                  {cs.views === 'all' ? 'Todas las vistas' : cs.views.join(', ')}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomSlot(cs.id)}
                              className="p-1.5 rounded border border-md-outline-variant text-md-on-surface-variant hover:text-red-600 dark:hover:text-red-300 hover:border-red-500/40 cursor-pointer shrink-0"
                              title="Eliminar Custom Slot"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Unassigned Layers Quick Converter */}
                {unassignedRawPaths.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-md-outline-variant">
                    <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                      Capas del PSD aún sin asignar ({unassignedRawPaths.length})
                    </div>
                    <div className="max-h-52 overflow-y-auto studio-scroll divide-y divide-md-outline-variant/70 border border-md-outline-variant rounded-lg bg-md-surface-lowest">
                      {unassignedRawPaths.slice(0, 60).map((rp) => {
                        const thumb = thumbnails[rp];
                        return (
                          <div
                            key={rp}
                            className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-6 h-6 rounded bg-md-surface-low border border-md-outline-variant flex items-center justify-center overflow-hidden shrink-0">
                                {thumb ? (
                                  <img src={thumb} alt={rp} className="max-w-full max-h-full object-contain" />
                                ) : null}
                              </div>
                              <span className="font-mono text-[11px] text-md-on-surface truncate">
                                {rp}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleQuickCreateCustomFromLayer(rp)}
                              className="px-2 py-1 text-[11px] rounded bg-md-surface-container hover:bg-md-primary text-md-on-surface hover:text-md-on-primary cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                            >
                              + Custom Slot
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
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

          {/* Checklist Visual de Estándar Oficial & Dirección de Arte */}
          {standardAudit && (
            <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-md-on-surface">
                  Checklist de Estándar y Arte
                </div>
                <button
                  type="button"
                  onClick={() => downloadNormalizedPsd(bundle)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                  title="Exporta un archivo .PSD respetando los cambios y nombres actuales"
                >
                  <Download className="w-2.5 h-2.5" />
                  .PSD normalizado
                </button>
              </div>

              <div className="space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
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
                    <span className="font-medium text-md-on-surface">View-Side completo</span>
                    <span
                      className={`font-mono text-[10px] ${
                        standardAudit.viewSide.isComplete
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {!standardAudit.viewSide.present
                        ? 'Inactiva'
                        : standardAudit.viewSide.isComplete
                          ? 'Completo'
                          : `Parcial (A–H: ${standardAudit.viewSide.mouthChartLetters.length}/8)`}
                    </span>
                  </div>
                  {standardAudit.viewSide.present && !standardAudit.viewSide.isComplete && (
                    <div className="text-[10px] text-md-on-surface-variant leading-snug">
                      Ojo: {standardAudit.viewSide.eyeStateCount} est. · Ceja:{' '}
                      {standardAudit.viewSide.browStateCount} est. · Boca:{' '}
                      {standardAudit.viewSide.hasRestingMouth ? 'Reposo OK' : 'Sin Reposo'}
                      {standardAudit.viewSide.missingMouthLetters.length > 0
                        ? ` · Falta ${standardAudit.viewSide.missingMouthLetters.join(',')}`
                        : ''}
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
                        : standardAudit.strictPathIssues.slice(0, 4)
                      ).map((issue) => (
                        <div
                          key={issue.rawPath}
                          className="text-[10px] px-2 py-1 rounded bg-md-surface-lowest border border-amber-600/30 space-y-0.5"
                        >
                          <div className="font-mono text-md-on-surface truncate" title={issue.rawPath}>
                            {issue.rawPath}
                          </div>
                          <div className="text-md-on-surface-variant">{issue.issue}</div>
                          {issue.suggestedPath && (
                            <button
                              type="button"
                              onClick={() =>
                                handleApplyNodeRename(issue.rawPath, issue.suggestedPath!, false)
                              }
                              className="text-[10px] font-mono text-md-primary hover:underline cursor-pointer truncate block max-w-full"
                            >
                              → Renombrar a {issue.suggestedPath}
                            </button>
                          )}
                        </div>
                      ))}
                      {standardAudit.strictPathIssues.length > 4 && (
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
            </div>
          )}

          {/* Per-View Readiness Matrix */}
          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-md-on-surface">
              Estado por Vista del Personaje
            </div>
            <div className="divide-y divide-md-outline-variant/70">
              {effectiveReadiness.views.map((v) => (
                <div key={v.ang} className="py-2 flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-md-on-surface">{v.label}</div>
                    {v.status === 'partial' && v.missingItems.length > 0 && (
                      <div className="text-[11px] text-md-on-surface-variant truncate">
                        Falta: {v.missingItems.join(', ')}
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[11px] font-mono shrink-0 ${
                      v.status === 'ready'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : v.status === 'partial'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-md-on-surface-variant/60'
                    }`}
                  >
                    {v.status === 'ready'
                      ? 'Lista'
                      : v.status === 'partial'
                        ? `Parcial (${v.presentCount}/${v.totalChecks})`
                        : 'Inactiva'}
                  </span>
                </div>
              ))}
            </div>
          </div>
          {/* Compact Inheritance Matrix + C/S/L Triplets Summary */}
          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 text-xs font-semibold text-md-on-surface">
                <span>Herencia por Vista</span>
                <InfoTip
                  title="Herencia por Vista y C/S/L"
                  text="Muestra qué vistas usan dibujo propio y cuáles heredan de Shared/ o se espejan automáticamente. C/S/L indica carpetas con capas separadas de Color, Sombra y Línea."
                />
              </div>
              {(bundle.capabilities.tripletNodesCount ?? 0) > 0 && (
                <span className="px-1.5 py-0.5 rounded border border-cyan-600/35 dark:border-cyan-500/40 bg-cyan-500/12 text-[10px] font-mono tabular-nums text-cyan-800 dark:text-cyan-300">
                  C/S/L: {bundle.capabilities.tripletNodesCount}
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[10px] font-mono border-collapse">
                <thead>
                  <tr className="text-md-on-surface-variant border-b border-md-outline-variant">
                    <th className="text-left py-1 pr-1.5 font-normal">Vista</th>
                    <th className="text-center py-1 px-1 font-normal">Torso</th>
                    <th className="text-center py-1 px-1 font-normal">Cuello</th>
                    <th className="text-center py-1 px-1 font-normal">Piernas</th>
                    <th className="text-center py-1 px-1 font-normal">Cráneo</th>
                    <th className="text-center py-1 px-1 font-normal">Ojos</th>
                    <th className="text-center py-1 pl-1 font-normal">Bocas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-md-outline-variant/60">
                  {(
                    [
                      ['fr', 'Frontal', 'Frt', 'Legs-F'],
                      ['q3', '3/4', 'Aren', 'Legs-S'],
                      ['profile', 'Perfil', 'Prof', 'Legs-Side'],
                      ['back34', 'Esp. 3/4', 'Back34', 'Legs-Back-3Q'],
                      ['back0', 'Esp. 0', 'Back0', 'Legs-Back-0'],
                    ] as const
                  ).map(([ang, shortLbl, pfx, legsKey]) => {
                    const isBack = ang === 'back34' || ang === 'back0';
                    const isTriplet = (key?: string) => hasNodeTriplet(bundle.nodes, key);
                    const cellStatus = (
                      ownKey: string,
                      sharedKey?: string,
                      mirrored = false
                    ): { txt: string; cls: string } => {
                      const own = bundle.nodes[ownKey];
                      const sh = sharedKey ? bundle.nodes[sharedKey] : undefined;
                      if (own?.provenance === 'own' || (own && !own.provenance)) {
                        return {
                          txt: isTriplet(ownKey) ? 'C·S·L' : 'Propia',
                          cls: 'border-emerald-600/35 dark:border-emerald-500/40 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
                        };
                      }
                      if (own?.provenance === 'mirrored' || mirrored) {
                        return {
                          txt: 'Espejo',
                          cls: 'border-cyan-600/35 dark:border-cyan-500/40 bg-cyan-500/12 text-cyan-800 dark:text-cyan-300',
                        };
                      }
                      if (sh || own?.provenance === 'shared') {
                        return {
                          txt: isTriplet(sharedKey || ownKey) ? 'S·C/S/L' : 'Shared',
                          cls: 'border-md-outline-variant bg-md-surface-container text-md-on-surface',
                        };
                      }
                      return {
                        txt: '—',
                        cls: 'border-transparent text-md-on-surface-variant/50',
                      };
                    };

                    const torsoSt = cellStatus(`${pfx}/Body/Torso/Base`, 'Body/Torso/Base');
                    const neckSt = cellStatus(`${pfx}/Neck/Base/Color`, 'Shared/Neck/Base/Color');
                    const legsFallback =
                      ang === 'back0' ? 'Body/Legs-F' : ang === 'fr' ? 'Body/Legs-F' : 'Body/Legs-S';
                    const legsSt = cellStatus(
                      `${pfx}/Body/${legsKey}`,
                      bundle.nodes[`Body/${legsKey}`] ? `Body/${legsKey}` : legsFallback
                    );
                    const headSt = cellStatus(`${pfx}/Head-Base`);
                    const eyeSampleKey =
                      ang === 'profile'
                        ? 'Prof/Face/Eye'
                        : `${pfx}/Face/Eyes/${bundle.capabilities.eyeStates[0] || 'Open'}/Left/Base`;
                    const eyeRightMirrored =
                      ang === 'fr' &&
                      Boolean(
                        bundle.nodes[
                          `Frt/Face/Eyes/${bundle.capabilities.eyeStates[0] || 'Open'}/Right/Base`
                        ]?.provenance === 'mirrored'
                      );
                    const eyesSt = isBack
                      ? { txt: 'N/A', cls: 'border-transparent text-md-on-surface-variant/50' }
                      : cellStatus(eyeSampleKey, undefined, eyeRightMirrored);
                    const mouthSampleKey =
                      ang === 'profile'
                        ? 'Prof/Face/Mouth'
                        : `${pfx}/Face/Resting-Mouth/${bundle.capabilities.restingMouths[0] || 'Neutral'}`;
                    const mouthsSt = isBack
                      ? { txt: 'N/A', cls: 'border-transparent text-md-on-surface-variant/50' }
                      : cellStatus(mouthSampleKey);

                    return (
                      <tr key={ang}>
                        <td className="py-1.5 pr-1.5 text-md-on-surface whitespace-nowrap">
                          {shortLbl}
                        </td>
                        {[torsoSt, neckSt, legsSt, headSt, eyesSt, mouthsSt].map((st, idx) => (
                          <td key={idx} className="py-1 px-0.5 text-center">
                            <span
                              className={`inline-block px-1 py-0.5 rounded border text-[9px] leading-none whitespace-nowrap ${st.cls}`}
                            >
                              {st.txt}
                            </span>
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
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
              handleVariantFolderChange(pickerState.variantField, selectedPath);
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
              handleVariantFolderChange(pickerState.variantField, '');
            } else if (pickerState.kind === 'custom') {
              setCustomSourcePath('');
            }
          }}
          onClose={() => setPickerState(null)}
        />
      )}
    </div>
  );
}
