import {
  Copy,
  Download,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BODY_POSE_CATEGORY_LABEL,
  bodyPoseToExpressionPatch,
  describeArmRuleShort,
  getAvailableAnglesFromCapabilities,
  resolveArmEffectiveRule,
  resolveArmPoseForIntent,
  resolveBodyPosesForRig,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
} from '../rig/armResolver';
import { DEFAULT_EXPRESSION, formatMouthLabel, HEAD_ANGLE_LABELS, RIG_CONSTANTS } from '../rig/defaultProfiles';
import { getCameraViewsForBundle, paintRigThumbnail } from '../rig/renderer';
import {
  GESTURE_CATEGORIES,
  GESTURE_CATEGORY_LABEL,
  GESTURE_DYNAMIC_LABELS,
  gestureToExpressionPatch,
  type GestureAction,
  type GestureCategory,
  type GestureEntryDynamic,
} from '../rig/sceneDirector';
import type {
  BodyPoseCategory,
  BodyPosePreset,
  BrowState,
  CharacterView,
  ExpressionState,
  EyeState,
  HeadAngle,
  MouthChartId,
  RigAssetBundle,
  RigPoseProfile,
} from '../types/rig';

type GuideTabId = 'turnaround' | 'body_poses' | 'library' | 'mouths' | 'eyes' | 'brows' | 'turn';

interface ExpressionMatrixViewProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  currentExpr: ExpressionState;
  expressionLibrary: GestureAction[];
  onSelectPatch: (patch: Partial<ExpressionState>) => void;
  onOpenLibraryItemInStudio: (item: GestureAction) => void;
  onUpsertLibraryItem: (item: GestureAction) => void;
  onDuplicateLibraryItem: (item: GestureAction) => void;
  onDeleteLibraryItem: (id: string) => void;
  onResetDefaultLibrary: () => void;
  onSaveBodyPose?: (pose: BodyPosePreset) => void;
  onDeleteBodyPose?: (poseId: string) => void;
}

interface ThumbTileProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  baseExpr: ExpressionState;
  patch: Partial<ExpressionState>;
  crop: { x: number; y: number; w: number; h: number };
  label: string;
  sub?: string;
  onClick: () => void;
}

function ThumbTile({
  bundle,
  profile,
  baseExpr,
  patch,
  crop,
  label,
  sub,
  onClick,
}: ThumbTileProps) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const merged: ExpressionState = {
      ...baseExpr,
      yaw: 0,
      pitch: 0,
      bodyTurn: 0,
      ...patch,
    };
    paintRigThumbnail(cv, bundle, merged, profile, crop, 160);
  }, [bundle, profile, baseExpr, patch, crop]);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col items-stretch text-left bg-[#141C2B] hover:bg-[#1E293B] border border-slate-800 hover:border-blue-500/60 rounded-lg overflow-hidden transition-colors cursor-pointer"
    >
      <div className="stage-checker w-full aspect-[4/3] flex items-center justify-center overflow-hidden p-1.5">
        <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
      </div>
      <div className="px-2.5 py-2 border-t border-slate-800/80">
        <div className="text-xs font-medium text-slate-200 group-hover:text-white truncate">
          {label}
        </div>
        {sub && (
          <div className="text-[11px] text-slate-400 font-mono truncate mt-0.5">{sub}</div>
        )}
      </div>
    </button>
  );
}

interface LibraryCardProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  item: GestureAction;
  previewAng: HeadAngle;
  previewFraming: 'face' | 'bust';
  onOpenInStudio: () => void;
  onDuplicate: () => void;
  onEditMeta: () => void;
  onDelete?: () => void;
}

function LibraryShowcaseCard({
  bundle,
  profile,
  item,
  previewAng,
  previewFraming,
  onOpenInStudio,
  onDuplicate,
  onEditMeta,
  onDelete,
}: LibraryCardProps) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);

  const crop = useMemo(() => {
    if (bundle.rigDefinition.rigMode === 'aren_legacy') {
      const shift = previewAng === 'fr' ? 70 : 0;
      if (previewFraming === 'bust') {
        return { x: 80 + shift * 0.4, y: 105, w: 780, h: 720 };
      }
      return { x: 385 + shift, y: 215, w: 230, h: 245 };
    }
    const views = getCameraViewsForBundle(bundle);
    return previewFraming === 'bust' ? views.bust : views.face;
  }, [bundle, previewAng, previewFraming]);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const exprPatch = gestureToExpressionPatch(
      item,
      bundle.capabilities,
      previewAng,
      bundle.rigDefinition
    );
    const merged: ExpressionState = {
      ...DEFAULT_EXPRESSION,
      ...exprPatch,
      ang: previewAng,
    };
    paintRigThumbnail(cv, bundle, merged, profile, crop, 190);
  }, [bundle, profile, item, previewAng, crop]);

  return (
    <div className="flex flex-col bg-[#141C2B] border border-slate-800 hover:border-slate-700 rounded-lg overflow-hidden transition-colors">
      <button
        type="button"
        onClick={onOpenInStudio}
        title="Clic para abrir y esculpir esta variante en Estudio"
        className="group text-left cursor-pointer"
      >
        <div className="stage-checker w-full aspect-[4/3] flex items-center justify-center overflow-hidden p-2">
          <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
        </div>
        <div className="px-3 pt-2.5 pb-2 border-t border-slate-800/80 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-100 group-hover:text-blue-300 truncate">
              {item.name}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {GESTURE_CATEGORY_LABEL[item.category]} · {item.patch.mouthChart} ·{' '}
            {GESTURE_DYNAMIC_LABELS[item.entryDynamic]}
          </div>
          <p className="text-[11px] text-slate-400/90 line-clamp-1">{item.description}</p>
        </div>
      </button>

      <div className="mt-auto px-2 py-1.5 border-t border-slate-800/80 bg-[#0F172A]/60 flex items-center gap-1">
        <button
          type="button"
          onClick={onOpenInStudio}
          className="flex-1 py-1 px-2 text-[11px] font-medium rounded bg-blue-600/15 hover:bg-blue-600/25 text-blue-200 flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3 h-3" />
          Estudio
        </button>
        <button
          type="button"
          onClick={onDuplicate}
          title="Duplicar como nueva variante"
          className="py-1 px-2 text-[11px] rounded hover:bg-slate-800 text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Copy className="w-3 h-3" />
          Variante
        </button>
        <button
          type="button"
          onClick={onEditMeta}
          title="Editar nombre, categoría o descripción"
          className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 cursor-pointer"
        >
          <Pencil className="w-3 h-3" />
        </button>
        {onDelete && !item.isBuiltIn && (
          <button
            type="button"
            onClick={onDelete}
            title="Eliminar variante personalizada"
            className="p-1.5 rounded hover:bg-red-500/15 text-red-300/80 hover:text-red-200 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
}

interface TurnaroundViewCardProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  baseExpr: ExpressionState;
  viewAngle: HeadAngle;
  posePatch: Partial<ExpressionState>;
  poseName: string;
  framing: 'full' | 'bust';
  onOpenInStudio: () => void;
}

function TurnaroundViewCard({
  bundle,
  profile,
  baseExpr,
  viewAngle,
  posePatch,
  poseName,
  framing,
  onOpenInStudio,
}: TurnaroundViewCardProps) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const caps = bundle.capabilities;

  const crop = useMemo(() => {
    const views = getCameraViewsForBundle(bundle);
    return framing === 'bust' ? views.bust : views.full;
  }, [bundle, framing]);

  const mergedExpr = useMemo<ExpressionState>(
    () => ({
      ...baseExpr,
      ...posePatch,
      ang: viewAngle,
      yaw: 0,
      pitch: 0,
      bodyTurn: 0,
    }),
    [baseExpr, posePatch, viewAngle]
  );

  const armRInfo = useMemo(
    () => caps.armPosesRight.find((p) => p.id === mergedExpr.armR),
    [caps.armPosesRight, mergedExpr.armR]
  );
  const armLInfo = useMemo(
    () => caps.armPosesLeft.find((p) => p.id === mergedExpr.armL),
    [caps.armPosesLeft, mergedExpr.armL]
  );

  const isBackView = viewAngle === 'back34' || viewAngle === 'back0';
  const ruleR = useMemo(
    () =>
      resolveArmEffectiveRule(
        bundle.rigDefinition,
        viewAngle as CharacterView,
        mergedExpr.armR,
        armRInfo?.forearmPath,
        armRInfo?.pass || 'Behind',
        isBackView,
        armRInfo?.pass === 'Behind',
        armRInfo?.upperArmPath,
        'Right',
        armRInfo?.label
      ),
    [bundle.rigDefinition, viewAngle, mergedExpr.armR, armRInfo, isBackView]
  );
  const ruleL = useMemo(
    () =>
      resolveArmEffectiveRule(
        bundle.rigDefinition,
        viewAngle as CharacterView,
        mergedExpr.armL,
        armLInfo?.forearmPath,
        armLInfo?.pass || 'Front',
        isBackView,
        armLInfo?.pass === 'Behind',
        armLInfo?.upperArmPath,
        'Left',
        armLInfo?.label
      ),
    [bundle.rigDefinition, viewAngle, mergedExpr.armL, armLInfo, isBackView]
  );

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    paintRigThumbnail(cv, bundle, mergedExpr, profile, crop, 260);
  }, [bundle, profile, mergedExpr, crop]);

  return (
    <div className="flex flex-col bg-[#141C2B] border border-slate-800 hover:border-blue-500/50 rounded-lg overflow-hidden transition-colors">
      <button
        type="button"
        onClick={onOpenInStudio}
        title="Abrir esta vista y pose en Estudio"
        className="group text-left cursor-pointer"
      >
        <div className="stage-checker w-full aspect-[3/4] flex items-center justify-center overflow-hidden p-2">
          <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
        </div>
        <div className="px-3 py-2.5 border-t border-slate-800/80 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-100 group-hover:text-blue-300">
              {HEAD_ANGLE_LABELS[viewAngle]}
            </span>
            <span className="text-[10px] font-mono tabular-nums text-slate-400">Pose 0</span>
          </div>
          <div className="text-[11px] text-slate-400 truncate">{poseName}</div>
          <div className="pt-1 border-t border-slate-800/70 space-y-0.5 text-[10px] font-mono text-slate-400">
            <div className="truncate">
              <span className="text-slate-500">Der:</span> {describeArmRuleShort(ruleR)}
            </div>
            <div className="truncate">
              <span className="text-slate-500">Izq:</span> {describeArmRuleShort(ruleL)}
            </div>
          </div>
        </div>
      </button>
    </div>
  );
}

interface BodyPoseCardProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  baseExpr: ExpressionState;
  pose: BodyPosePreset;
  previewAng: HeadAngle;
  framing: 'full' | 'bust';
  onApplyInStudio: () => void;
  onDelete?: () => void;
}

function BodyPoseCard({
  bundle,
  profile,
  baseExpr,
  pose,
  previewAng,
  framing,
  onApplyInStudio,
  onDelete,
}: BodyPoseCardProps) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const caps = bundle.capabilities;

  const crop = useMemo(() => {
    const views = getCameraViewsForBundle(bundle);
    return framing === 'bust' ? views.bust : views.full;
  }, [bundle, framing]);

  const posePatch = useMemo(
    () => bodyPoseToExpressionPatch(pose, caps, bundle.rigDefinition, previewAng as CharacterView),
    [pose, caps, bundle.rigDefinition, previewAng]
  );

  const armRInfo = caps.armPosesRight.find((p) => p.id === (posePatch.armR || pose.armR));
  const armLInfo = caps.armPosesLeft.find((p) => p.id === (posePatch.armL || pose.armL));
  const isBackView = previewAng === 'back34' || previewAng === 'back0';

  const ruleR = resolveArmEffectiveRule(
    bundle.rigDefinition,
    previewAng as CharacterView,
    posePatch.armR || pose.armR,
    armRInfo?.forearmPath,
    armRInfo?.pass || 'Behind',
    isBackView,
    armRInfo?.pass === 'Behind',
    armRInfo?.upperArmPath,
    'Right',
    armRInfo?.label
  );
  const ruleL = resolveArmEffectiveRule(
    bundle.rigDefinition,
    previewAng as CharacterView,
    posePatch.armL || pose.armL,
    armLInfo?.forearmPath,
    armLInfo?.pass || 'Front',
    isBackView,
    armLInfo?.pass === 'Behind',
    armLInfo?.upperArmPath,
    'Left',
    armLInfo?.label
  );

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const merged: ExpressionState = {
      ...baseExpr,
      ...posePatch,
      ang: previewAng,
      yaw: 0,
      pitch: 0,
    };
    paintRigThumbnail(cv, bundle, merged, profile, crop, 220);
  }, [bundle, profile, baseExpr, posePatch, previewAng, crop]);

  const compatibleViewsText =
    pose.allowedViews && pose.allowedViews.length > 0
      ? pose.allowedViews.map((v) => HEAD_ANGLE_LABELS[v]).join(' / ')
      : 'Todas';

  return (
    <div className="flex flex-col bg-[#141C2B] border border-slate-800 hover:border-slate-700 rounded-lg overflow-hidden transition-colors">
      <button
        type="button"
        onClick={onApplyInStudio}
        title="Probar esta pose corporal en Estudio"
        className="group text-left cursor-pointer"
      >
        <div className="stage-checker w-full aspect-[4/3] flex items-center justify-center overflow-hidden p-2">
          <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
        </div>
        <div className="px-3 pt-2.5 pb-2 border-t border-slate-800/80 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-100 group-hover:text-blue-300 truncate">
              {pose.name}
            </span>
            {!pose.isBuiltIn && (
              <span className="text-[10px] font-mono text-amber-300 shrink-0">Custom</span>
            )}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {BODY_POSE_CATEGORY_LABEL[pose.category]} · Vistas: {compatibleViewsText}
          </div>
          <p className="text-[11px] text-slate-400/90 line-clamp-2">{pose.aiUsageHint}</p>
          <div className="pt-1 border-t border-slate-800/60 space-y-0.5 text-[10px] font-mono text-slate-400">
            <div className="truncate">
              <span className="text-slate-500">Der:</span> {describeArmRuleShort(ruleR)}
            </div>
            <div className="truncate">
              <span className="text-slate-500">Izq:</span> {describeArmRuleShort(ruleL)}
            </div>
          </div>
        </div>
      </button>

      <div className="mt-auto px-2 py-1.5 border-t border-slate-800/80 bg-[#0F172A]/60 flex items-center gap-1">
        <button
          type="button"
          onClick={onApplyInStudio}
          className="flex-1 py-1 px-2 text-[11px] font-medium rounded bg-blue-600/15 hover:bg-blue-600/25 text-blue-200 flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3 h-3" />
          Probar en Estudio
        </button>
        {onDelete && !pose.isBuiltIn && (
          <button
            type="button"
            onClick={onDelete}
            title="Eliminar pose personalizada"
            className="p-1.5 rounded hover:bg-red-500/15 text-red-300/80 hover:text-red-200 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
}

export function ExpressionMatrixView({
  bundle,
  profile,
  currentExpr,
  expressionLibrary,
  onSelectPatch,
  onOpenLibraryItemInStudio,
  onUpsertLibraryItem,
  onDuplicateLibraryItem,
  onDeleteLibraryItem,
  onResetDefaultLibrary,
  onSaveBodyPose,
  onDeleteBodyPose,
}: ExpressionMatrixViewProps) {
  const [tab, setTab] = useState<GuideTabId>('turnaround');
  const [catFilter, setCatFilter] = useState<'all' | GestureCategory>('all');
  const [poseCatFilter, setPoseCatFilter] = useState<'all' | BodyPoseCategory>('all');
  const [searchText, setSearchText] = useState('');
  const [previewAng, setPreviewAng] = useState<HeadAngle>(currentExpr.ang);
  const [previewFraming, setPreviewFraming] = useState<'face' | 'bust'>('face');
  const [turnaroundFraming, setTurnaroundFraming] = useState<'full' | 'bust'>('full');
  const [turnaroundPoseId, setTurnaroundPoseId] = useState<string>('pose_idle_neutral');
  const [editingMeta, setEditingMeta] = useState<GestureAction | null>(null);
  const [showNewPoseForm, setShowNewPoseForm] = useState(false);
  const [newPoseName, setNewPoseName] = useState('');
  const [newPoseCat, setNewPoseCat] = useState<BodyPoseCategory>('open');
  const [newPoseHint, setNewPoseHint] = useState('');

  const caps = bundle.capabilities;
  const bodyPoses = useMemo(
    () => resolveBodyPosesForRig(bundle.rigDefinition, caps),
    [bundle.rigDefinition, caps]
  );

  const eyeOptions =
    caps.eyeStates.length > 0
      ? caps.eyeStates
      : bundle.rigDefinition.rigMode === 'aren_legacy'
        ? [...RIG_CONSTANTS.eyes]
        : [];
  const browOptions =
    caps.browStates.length > 0
      ? caps.browStates
      : bundle.rigDefinition.rigMode === 'aren_legacy'
        ? [...RIG_CONSTANTS.brows]
        : [];
  const restOptions =
    caps.restingMouths.length > 0
      ? caps.restingMouths
      : bundle.rigDefinition.rigMode === 'aren_legacy'
        ? [...RIG_CONSTANTS.restingMouths]
        : [];
  const letterOptions =
    caps.mouthLetters.length > 0
      ? caps.mouthLetters
      : bundle.rigDefinition.rigMode === 'aren_legacy'
        ? [...RIG_CONSTANTS.letters]
        : [];

  const ang = currentExpr.ang;
  const dynamicViews = useMemo(() => getCameraViewsForBundle(bundle), [bundle]);
  const isLegacy = bundle.rigDefinition.rigMode === 'aren_legacy';
  const shift = ang === 'fr' ? 82 : 0;

  const FACE_CROP = isLegacy
    ? { x: 395 + shift, y: 235, w: 190, h: 210 }
    : {
        x: Math.round(dynamicViews.face.x + dynamicViews.face.w * 0.16),
        y: Math.round(dynamicViews.face.y + dynamicViews.face.h * 0.25),
        w: Math.round(dynamicViews.face.w * 0.68),
        h: Math.round(dynamicViews.face.h * 0.68),
      };
  const EYE_CROP = isLegacy
    ? { x: 405 + shift, y: 280, w: 175, h: 80 }
    : {
        x: Math.round(dynamicViews.face.x + dynamicViews.face.w * 0.18),
        y: Math.round(dynamicViews.face.y + dynamicViews.face.h * 0.38),
        w: Math.round(dynamicViews.face.w * 0.64),
        h: Math.round(dynamicViews.face.h * 0.3),
      };
  const BROW_CROP = isLegacy
    ? { x: 405 + shift, y: 240, w: 175, h: 110 }
    : {
        x: Math.round(dynamicViews.face.x + dynamicViews.face.w * 0.18),
        y: Math.round(dynamicViews.face.y + dynamicViews.face.h * 0.28),
        w: Math.round(dynamicViews.face.w * 0.64),
        h: Math.round(dynamicViews.face.h * 0.36),
      };
  const HEAD_CROP = isLegacy
    ? { x: 320 + shift * 0.4, y: 100, w: 420, h: 410 }
    : dynamicViews.head;

  const availableAngles = useMemo<HeadAngle[]>(
    () => getAvailableAnglesFromCapabilities(bundle.capabilities),
    [bundle.capabilities]
  );

  const effectivePreviewAng: HeadAngle = availableAngles.includes(previewAng)
    ? previewAng
    : availableAngles[0] || currentExpr.ang;

  const safeThumbBaseExpr = useMemo<ExpressionState>(() => {
    const safeAng: HeadAngle = availableAngles.includes(currentExpr.ang)
      ? currentExpr.ang
      : availableAngles[0] || 'q3';
    return {
      ...DEFAULT_EXPRESSION,
      ang: safeAng,
      eyeR: resolveEyeForBundle(caps, currentExpr.eyeR),
      eyeL: resolveEyeForBundle(caps, currentExpr.eyeL),
      browR: resolveBrowForBundle(caps, currentExpr.browR),
      browL: resolveBrowForBundle(caps, currentExpr.browL),
      rest: resolveRestMouthForBundle(caps, currentExpr.rest),
      armR: resolveArmPoseForIntent(caps, 'Right', safeAng === 'fr' ? 'rest' : 'point', undefined, safeAng),
      armL: resolveArmPoseForIntent(caps, 'Left', safeAng === 'fr' ? 'rest' : 'palm', undefined, safeAng),
    };
  }, [availableAngles, caps, currentExpr]);

  const neutralTurnaroundExpr = useMemo<ExpressionState>(() => {
    const neutralAng: HeadAngle = availableAngles[0] || 'q3';
    return {
      ...DEFAULT_EXPRESSION,
      ang: neutralAng,
      eyeR: resolveEyeForBundle(caps, 'Open'),
      eyeL: resolveEyeForBundle(caps, 'Open'),
      browR: resolveBrowForBundle(caps, 'Neutral'),
      browL: resolveBrowForBundle(caps, 'Neutral'),
      rest: resolveRestMouthForBundle(caps, 'Neutral'),
      armR: resolveArmPoseForIntent(caps, 'Right', 'rest', undefined, neutralAng),
      armL: resolveArmPoseForIntent(caps, 'Left', 'rest', undefined, neutralAng),
      yaw: 0,
      pitch: 0,
      bodyTurn: 0,
    };
  }, [availableAngles, caps]);

  const selectedTurnaroundPose = useMemo(
    () => bodyPoses.find((p) => p.id === turnaroundPoseId) || bodyPoses[0],
    [bodyPoses, turnaroundPoseId]
  );

  const filteredBodyPoses = useMemo(
    () =>
      poseCatFilter === 'all'
        ? bodyPoses
        : bodyPoses.filter((p) => p.category === poseCatFilter),
    [bodyPoses, poseCatFilter]
  );

  const armRuleEntries = useMemo(() => {
    const cfg = bundle.rigDefinition.armRigConfig;
    const rows: Array<{ scope: string; target: string; summary: string }> = [];
    if (!cfg) return rows;
    if (cfg.forearmLinks) {
      for (const [k, r] of Object.entries(cfg.forearmLinks)) {
        if (!r) continue;
        const upLabel =
          r.upperArmPath === 'none'
            ? 'Solo antebrazo'
            : r.upperArmPath
              ? r.upperArmPath.split('/').pop() || r.upperArmPath
              : 'Auto';
        const orderLabel =
          r.elbowOrder === 'upper_over_forearm'
            ? 'Brazo sup. encima'
            : 'Antebrazo encima';
        rows.push({
          scope: 'Por pose',
          target: k,
          summary: `Upper=${upLabel} · ${orderLabel}`,
        });
      }
    }
    if (cfg.forearmTransformsByView || cfg.forearmLinksByView) {
      const legacyEntries = Object.entries(cfg.forearmLinksByView || {});
      const viewEntries = Object.entries(cfg.forearmTransformsByView || {});
      for (const [v, map] of [...viewEntries, ...legacyEntries]) {
        if (!map) continue;
        for (const [k, r] of Object.entries(map)) {
          if (!r) continue;
          rows.push({
            scope: `Ajuste ${HEAD_ANGLE_LABELS[v as HeadAngle] || v}`,
            target: k,
            summary: `Δ(${r.offsetX ?? 0}, ${r.offsetY ?? 0}) · Rot=${r.rotDeg ?? 0}°`,
          });
        }
      }
    }
    if (cfg.defaultByView) {
      for (const [v, r] of Object.entries(cfg.defaultByView)) {
        if (!r) continue;
        rows.push({
          scope: 'Vista',
          target: HEAD_ANGLE_LABELS[v as HeadAngle] || v,
          summary: `${r.elbowOrder || 'auto'} · Upper=${r.upperPass || 'auto_view'} · Forearm=${r.forearmPass || 'auto_view'}`,
        });
      }
    }
    if (cfg.byPoseOrForearm) {
      for (const [k, r] of Object.entries(cfg.byPoseOrForearm)) {
        if (!r) continue;
        rows.push({
          scope: 'Pose / Forearm',
          target: k,
          summary: `${r.elbowOrder || 'auto'} · Upper=${r.upperPass || 'auto_view'} · Forearm=${r.forearmPass || 'auto_view'}`,
        });
      }
    }
    if (cfg.byViewAndPose) {
      for (const [v, map] of Object.entries(cfg.byViewAndPose)) {
        if (!map) continue;
        for (const [k, r] of Object.entries(map)) {
          if (!r) continue;
          rows.push({
            scope: `${HEAD_ANGLE_LABELS[v as HeadAngle] || v} + Pose`,
            target: k,
            summary: `${r.elbowOrder || 'auto'} · Upper=${r.upperPass || 'auto_view'} · Forearm=${r.forearmPass || 'auto_view'}`,
          });
        }
      }
    }
    return rows;
  }, [bundle.rigDefinition.armRigConfig]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<GestureCategory, number>();
    for (const item of expressionLibrary) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    return counts;
  }, [expressionLibrary]);

  const filteredLibrary = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return expressionLibrary.filter((item) => {
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        GESTURE_CATEGORY_LABEL[item.category].toLowerCase().includes(q)
      );
    });
  }, [expressionLibrary, catFilter, searchText]);

  const handleExportTurnaroundSheet = () => {
    const count = Math.max(1, availableAngles.length);
    const cellW = 360;
    const cellH = 480;
    const headerH = 72;
    const footerH = 48;
    const pad = 24;
    const sheetW = pad * 2 + count * cellW + (count - 1) * 16;
    const sheetH = headerH + cellH + footerH + 24;

    const sheet = document.createElement('canvas');
    sheet.width = sheetW;
    sheet.height = sheetH;
    const ctx = sheet.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0B1120';
    ctx.fillRect(0, 0, sheetW, sheetH);

    ctx.fillStyle = '#F1F5F9';
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${bundle.rigDefinition.name || 'Personaje'} — Guía de Personaje · Turnaround Pose 0`,
      pad,
      36
    );
    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 13px system-ui, -apple-system, sans-serif';
    const poseTitle = selectedTurnaroundPose?.name || 'Reposo Neutro';
    ctx.fillText(
      `Postura base: ${poseTitle} · Encuadre: ${
        turnaroundFraming === 'bust' ? 'Busto' : 'Cuerpo completo'
      } · Vistas: ${availableAngles.map((a) => HEAD_ANGLE_LABELS[a]).join(' / ')}`,
      pad,
      58
    );

    const crop =
      turnaroundFraming === 'bust' ? dynamicViews.bust : dynamicViews.full;

    availableAngles.forEach((v, idx) => {
      const x = pad + idx * (cellW + 16);
      const y = headerH;

      ctx.fillStyle = '#141C2B';
      ctx.fillRect(x, y, cellW, cellH);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, cellW, cellH);

      const cellCanvas = document.createElement('canvas');
      const patch = selectedTurnaroundPose
        ? bodyPoseToExpressionPatch(selectedTurnaroundPose, caps, bundle.rigDefinition, v)
        : {};
      const exprForView: ExpressionState = {
        ...neutralTurnaroundExpr,
        ...patch,
        ang: v,
        yaw: 0,
        pitch: 0,
        bodyTurn: 0,
      };
      paintRigThumbnail(cellCanvas, bundle, exprForView, profile, crop, cellW - 24);

      const drawX = x + Math.round((cellW - cellCanvas.width) / 2);
      const drawY = y + Math.round((cellH - 36 - cellCanvas.height) / 2);
      ctx.drawImage(cellCanvas, drawX, Math.max(y + 8, drawY));

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 14px system-ui, -apple-system, sans-serif';
      ctx.fillText(HEAD_ANGLE_LABELS[v], x + 12, y + cellH - 12);
    });

    ctx.fillStyle = '#64748B';
    ctx.font = '400 12px monospace';
    ctx.fillText(
      `Reglas de brazos configuradas: ${armRuleEntries.length} · Poses corporales: ${bodyPoses.length} · Expresiones: ${expressionLibrary.length}`,
      pad,
      sheetH - 18
    );

    const link = document.createElement('a');
    const slug = (bundle.rigDefinition.name || 'personaje')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_');
    link.download = `guia_turnaround_${slug}.png`;
    link.href = sheet.toDataURL('image/png');
    link.click();
  };

  const handleCaptureCurrentBodyPose = () => {
    if (!onSaveBodyPose) return;
    const cleanName = newPoseName.trim() || 'Nueva Pose Corporal';
    const id = `pose_custom_${Date.now()}`;
    const pose: BodyPosePreset = {
      id,
      name: cleanName,
      category: newPoseCat,
      isBuiltIn: false,
      armR: currentExpr.armR,
      armL: currentExpr.armL,
      handR: currentExpr.handR,
      handL: currentExpr.handL,
      forearmRotR: currentExpr.forearmRotR,
      forearmRotL: currentExpr.forearmRotL,
      bodyTurn: currentExpr.bodyTurn,
      bodyDy: currentExpr.bodyDy,
      legsMode: currentExpr.legsMode,
      allowedViews: availableAngles,
      aiUsageHint:
        newPoseHint.trim() || `Postura corporal "${cleanName}" capturada desde Estudio.`,
    };
    onSaveBodyPose(pose);
    setNewPoseName('');
    setNewPoseHint('');
    setShowNewPoseForm(false);
  };

  const saveMetaEdits = () => {
    if (!editingMeta) return;
    onUpsertLibraryItem({
      ...editingMeta,
      name: editingMeta.name.trim() || 'Expresión sin título',
      description: editingMeta.description.trim() || 'Variante de expresión.',
    });
    setEditingMeta(null);
  };

  return (
    <div className="max-w-[1320px] mx-auto px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            Guía de Personaje · {bundle.rigDefinition.name || 'Personaje'}
          </h1>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            Turnaround de vistas en Pose 0 · Poses corporales ({bodyPoses.length}) · Reglas de brazos ({armRuleEntries.length}) · Expresiones ({expressionLibrary.length})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#141C2B] border border-slate-800 rounded-md">
          {(
            [
              ['turnaround', `Turnaround (${availableAngles.length})`],
              ['body_poses', `Poses Corporales (${bodyPoses.length})`],
              ['library', `Expresiones (${expressionLibrary.length})`],
              ['mouths', 'Bocas'],
              ...(eyeOptions.length > 0 ? ([['eyes', `Ojos (${eyeOptions.length})`]] as const) : []),
              ...(browOptions.length > 0 ? ([['brows', `Cejas (${browOptions.length})`]] as const) : []),
              ['turn', 'Prueba −1 / 0 / +1'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                tab === id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {tab === 'turnaround' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span className="text-slate-400">Postura en Hoja:</span>
                <select
                  value={selectedTurnaroundPose?.id || 'pose_idle_neutral'}
                  onChange={(e) => setTurnaroundPoseId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-[#141C2B] border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  {bodyPoses.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-center gap-1 p-0.5 bg-[#141C2B] border border-slate-800 rounded-md">
                {(
                  [
                    ['full', 'Cuerpo completo'],
                    ['bust', 'Busto'],
                  ] as const
                ).map(([fId, fLbl]) => (
                  <button
                    key={fId}
                    type="button"
                    onClick={() => setTurnaroundFraming(fId)}
                    className={`px-2.5 py-1 text-[11px] rounded cursor-pointer whitespace-nowrap ${
                      turnaroundFraming === fId
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {fLbl}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportTurnaroundSheet}
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar Hoja PNG
            </button>
          </div>

          <div
            className="grid gap-4"
            style={{
              gridTemplateColumns: `repeat(${Math.min(Math.max(availableAngles.length, 1), 5)}, minmax(200px, 1fr))`,
            }}
          >
            {availableAngles.map((angOpt) => {
              const posePatch = selectedTurnaroundPose
                ? bodyPoseToExpressionPatch(
                    selectedTurnaroundPose,
                    caps,
                    bundle.rigDefinition,
                    angOpt
                  )
                : {};
              return (
                <TurnaroundViewCard
                  key={angOpt}
                  bundle={bundle}
                  profile={profile}
                  baseExpr={neutralTurnaroundExpr}
                  viewAngle={angOpt}
                  posePatch={posePatch}
                  poseName={selectedTurnaroundPose?.name || 'Reposo Neutro'}
                  framing={turnaroundFraming}
                  onOpenInStudio={() =>
                    onSelectPatch({
                      ...posePatch,
                      ang: angOpt,
                      yaw: 0,
                      pitch: 0,
                      bodyTurn: 0,
                    })
                  }
                />
              );
            })}
          </div>

          <div className="p-3.5 rounded-lg border border-slate-800 bg-[#141C2B] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
            <div>
              Cada tarjeta muestra la Pose 0 oficial del rig con las reglas reales de capas de brazos por vista y por Forearm. Haz clic en cualquier vista para editarla en Estudio.
            </div>
            <div className="font-mono text-[11px] text-slate-300 tabular-nums whitespace-nowrap">
              {bundle.canvasWidth}×{bundle.canvasHeight}px · {caps.customSlots.length} custom slots · {armRuleEntries.length} reglas de brazo
            </div>
          </div>
        </div>
      )}

      {tab === 'body_poses' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPoseCatFilter('all')}
                className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  poseCatFilter === 'all'
                    ? 'border-blue-500 bg-blue-600/20 text-blue-100 font-medium'
                    : 'border-slate-800 bg-[#141C2B] text-slate-400 hover:text-slate-100'
                }`}
              >
                Todas ({bodyPoses.length})
              </button>
              {(Object.keys(BODY_POSE_CATEGORY_LABEL) as BodyPoseCategory[]).map((catKey) => {
                const count = bodyPoses.filter((p) => p.category === catKey).length;
                if (count === 0) return null;
                return (
                  <button
                    key={catKey}
                    type="button"
                    onClick={() => setPoseCatFilter(catKey)}
                    className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      poseCatFilter === catKey
                        ? 'border-blue-500 bg-blue-600/20 text-blue-100 font-medium'
                        : 'border-slate-800 bg-[#141C2B] text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {BODY_POSE_CATEGORY_LABEL[catKey]} ({count})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-0.5 bg-[#141C2B] border border-slate-800 rounded-md">
                {availableAngles.map((angOpt) => (
                  <button
                    key={angOpt}
                    type="button"
                    onClick={() => setPreviewAng(angOpt)}
                    className={`px-2 py-1 text-[11px] rounded cursor-pointer whitespace-nowrap ${
                      effectivePreviewAng === angOpt
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {HEAD_ANGLE_LABELS[angOpt]}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-[#141C2B] border border-slate-800 rounded-md">
                {(
                  [
                    ['full', 'Cuerpo'],
                    ['bust', 'Busto'],
                  ] as const
                ).map(([fId, fLbl]) => (
                  <button
                    key={fId}
                    type="button"
                    onClick={() => setTurnaroundFraming(fId)}
                    className={`px-2 py-1 text-[11px] rounded cursor-pointer whitespace-nowrap ${
                      turnaroundFraming === fId
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {fLbl}
                  </button>
                ))}
              </div>

              {onSaveBodyPose && (
                <button
                  type="button"
                  onClick={() => setShowNewPoseForm((v) => !v)}
                  className="px-2.5 py-1.5 text-xs font-medium rounded border border-blue-500/40 bg-blue-600/15 hover:bg-blue-600/25 text-blue-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Capturar Pose Actual
                </button>
              )}
            </div>
          </div>

          {showNewPoseForm && onSaveBodyPose && (
            <div className="p-4 rounded-lg border border-blue-500/40 bg-[#141C2B] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-100">
                  Guardar postura corporal actual de Estudio en la Guía del Personaje
                </span>
                <button
                  type="button"
                  onClick={() => setShowNewPoseForm(false)}
                  className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Nombre de pose</span>
                  <input
                    type="text"
                    value={newPoseName}
                    onChange={(e) => setNewPoseName(e.target.value)}
                    placeholder="Ej. Palma Arriba Pensativo"
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Categoría</span>
                  <select
                    value={newPoseCat}
                    onChange={(e) => setNewPoseCat(e.target.value as BodyPoseCategory)}
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                  >
                    {(Object.keys(BODY_POSE_CATEGORY_LABEL) as BodyPoseCategory[]).map((ck) => (
                      <option key={ck} value={ck}>
                        {BODY_POSE_CATEGORY_LABEL[ck]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Uso dramático (para Escenas e IA)</span>
                  <input
                    type="text"
                    value={newPoseHint}
                    onChange={(e) => setNewPoseHint(e.target.value)}
                    placeholder="Cuándo usar esta pose corporal…"
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCaptureCurrentBodyPose}
                  className="px-3.5 py-1.5 text-xs font-medium rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                >
                  Guardar Pose Corporal
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredBodyPoses.map((pose) => (
              <BodyPoseCard
                key={pose.id}
                bundle={bundle}
                profile={profile}
                baseExpr={neutralTurnaroundExpr}
                pose={pose}
                previewAng={effectivePreviewAng}
                framing={turnaroundFraming}
                onApplyInStudio={() =>
                  onSelectPatch({
                    ...bodyPoseToExpressionPatch(
                      pose,
                      caps,
                      bundle.rigDefinition,
                      effectivePreviewAng
                    ),
                    ang: effectivePreviewAng,
                  })
                }
                onDelete={
                  !pose.isBuiltIn && onDeleteBodyPose
                    ? () => onDeleteBodyPose(pose.id)
                    : undefined
                }
              />
            ))}
          </div>

          <div className="p-4 rounded-lg border border-slate-800 bg-[#141C2B] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Layers className="w-3.5 h-3.5 text-blue-400" />
                Reglas de Capas de Brazos Configuradas ({armRuleEntries.length})
              </div>
              <span className="text-[11px] text-slate-400">
                Edítalas en Estudio → Brazo Der / Brazo Izq → Reglas de Capas del Brazo
              </span>
            </div>

            {armRuleEntries.length === 0 ? (
              <p className="text-xs text-slate-400">
                No hay reglas personalizadas todavía: se aplica el orden automático del rig según vista y pose base. Selecciona Brazo Der o Brazo Izq en Estudio para fijar reglas por Forearm (ej. PalmUp = Forearm &gt; Upper) o por vista.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {armRuleEntries.map((r, i) => (
                  <div
                    key={`${r.scope}-${r.target}-${i}`}
                    className="px-3 py-2 rounded border border-slate-800 bg-[#0F172A] flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span className="text-blue-300 font-medium">{r.scope}</span>
                      <span className="text-slate-500"> · </span>
                      <span className="font-mono text-slate-200">{r.target}</span>
                    </div>
                    <span className="font-mono text-slate-400 truncate">{r.summary}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'library' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar variante (ej. enojo, smirk, duda)…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#141C2B] border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-0.5 bg-[#141C2B] border border-slate-800 rounded-md">
                {availableAngles.map((angOpt) => (
                  <button
                    key={angOpt}
                    type="button"
                    onClick={() => setPreviewAng(angOpt)}
                    className={`px-2 py-1 text-[11px] rounded cursor-pointer whitespace-nowrap ${
                      effectivePreviewAng === angOpt
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {HEAD_ANGLE_LABELS[angOpt]}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-[#141C2B] border border-slate-800 rounded-md">
                {(
                  [
                    ['face', 'Cara'],
                    ['bust', 'Busto + Brazos'],
                  ] as const
                ).map(([fId, fLbl]) => (
                  <button
                    key={fId}
                    type="button"
                    onClick={() => setPreviewFraming(fId)}
                    className={`px-2 py-1 text-[11px] rounded cursor-pointer whitespace-nowrap ${
                      previewFraming === fId
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {fLbl}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onResetDefaultLibrary}
                className="px-2.5 py-1.5 text-[11px] rounded border border-slate-800 bg-[#141C2B] hover:bg-slate-800 text-slate-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                title="Restaurar expresiones base sin borrar tus variantes personalizadas"
              >
                <RotateCcw className="w-3 h-3" />
                Restaurar base
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCatFilter('all')}
              className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                catFilter === 'all'
                  ? 'border-blue-500 bg-blue-600/20 text-blue-100 font-medium'
                  : 'border-slate-800 bg-[#141C2B] text-slate-400 hover:text-slate-100'
              }`}
            >
              Todas ({expressionLibrary.length})
            </button>
            {GESTURE_CATEGORIES.filter((c) => (categoryCounts.get(c.id) ?? 0) > 0).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatFilter(cat.id)}
                className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  catFilter === cat.id
                    ? 'border-blue-500 bg-blue-600/20 text-blue-100 font-medium'
                    : 'border-slate-800 bg-[#141C2B] text-slate-400 hover:text-slate-100'
                }`}
              >
                {cat.label} ({categoryCounts.get(cat.id) ?? 0})
              </button>
            ))}
          </div>

          {editingMeta && (
            <div className="p-4 rounded-lg border border-blue-500/40 bg-[#141C2B] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-100">
                  Editar Variante de Biblioteca: {editingMeta.name}
                </div>
                <button
                  type="button"
                  onClick={() => setEditingMeta(null)}
                  className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Nombre</span>
                  <input
                    type="text"
                    value={editingMeta.name}
                    onChange={(e) =>
                      setEditingMeta((prev) => (prev ? { ...prev, name: e.target.value } : null))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Categoría</span>
                  <select
                    value={editingMeta.category}
                    onChange={(e) =>
                      setEditingMeta((prev) =>
                        prev ? { ...prev, category: e.target.value as GestureCategory } : null
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                  >
                    {GESTURE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Mouth Chart</span>
                  <select
                    value={editingMeta.patch.mouthChart}
                    onChange={(e) =>
                      setEditingMeta((prev) =>
                        prev
                          ? {
                              ...prev,
                              patch: {
                                ...prev.patch,
                                mouthChart: e.target.value as MouthChartId,
                              },
                            }
                          : null
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                  >
                    {bundle.capabilities.mouthCharts.map((mc) => (
                      <option key={mc} value={mc}>
                        {mc}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Dinámica de entrada</span>
                  <select
                    value={editingMeta.entryDynamic}
                    onChange={(e) =>
                      setEditingMeta((prev) =>
                        prev
                          ? {
                              ...prev,
                              entryDynamic: e.target.value as GestureEntryDynamic,
                            }
                          : null
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                  >
                    {(Object.keys(GESTURE_DYNAMIC_LABELS) as GestureEntryDynamic[]).map((d) => (
                      <option key={d} value={d}>
                        {GESTURE_DYNAMIC_LABELS[d]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={editingMeta.description}
                  onChange={(e) =>
                    setEditingMeta((prev) =>
                      prev ? { ...prev, description: e.target.value } : null
                    )
                  }
                  placeholder="Descripción breve de la expresión…"
                  className="flex-1 min-w-[240px] px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      saveMetaEdits();
                      onOpenLibraryItemInStudio(editingMeta);
                    }}
                    className="px-3 py-1.5 text-xs rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer"
                  >
                    Guardar y abrir en Estudio
                  </button>
                  <button
                    type="button"
                    onClick={saveMetaEdits}
                    className="px-3.5 py-1.5 text-xs font-medium rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                  >
                    Guardar cambios
                  </button>
                </div>
              </div>
            </div>
          )}

          {filteredLibrary.length === 0 ? (
            <div className="p-8 text-center rounded-lg border border-slate-800 bg-[#141C2B] text-xs text-slate-400">
              No hay variantes en esta categoría o búsqueda. Abre Estudio para esculpir una nueva expresión y pulsa "Guardar variante".
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredLibrary.map((item) => (
                <LibraryShowcaseCard
                  key={item.id}
                  bundle={bundle}
                  profile={profile}
                  item={item}
                  previewAng={effectivePreviewAng}
                  previewFraming={previewFraming}
                  onOpenInStudio={() => onOpenLibraryItemInStudio(item)}
                  onDuplicate={() => onDuplicateLibraryItem(item)}
                  onEditMeta={() =>
                    setEditingMeta({
                      ...item,
                      patch: {
                        ...item.patch,
                        reactions: item.patch.reactions ? { ...item.patch.reactions } : undefined,
                      },
                    })
                  }
                  onDelete={!item.isBuiltIn ? () => onDeleteLibraryItem(item.id) : undefined}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'mouths' && (
        <div className="space-y-6">
          {restOptions.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-200">
                Bocas en Reposo ({restOptions.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
                {restOptions.map((m) => (
                  <ThumbTile
                    key={m}
                    bundle={bundle}
                    profile={profile}
                    baseExpr={safeThumbBaseExpr}
                    patch={{ ang, mouthMode: 'rest', rest: m }}
                    crop={FACE_CROP}
                    label={formatMouthLabel(m)}
                    onClick={() => onSelectPatch({ mouthMode: 'rest', rest: m })}
                  />
                ))}
              </div>
            </section>
          )}

          {caps.mouthCharts.map((set) => (
            <section key={set} className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-200">
                Fonemas Lip-Sync · {set}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-3">
                {letterOptions.map((letter) => (
                  <ThumbTile
                    key={`${set}-${letter}`}
                    bundle={bundle}
                    profile={profile}
                    baseExpr={safeThumbBaseExpr}
                    patch={{ ang, mouthMode: set, letter }}
                    crop={FACE_CROP}
                    label={`${set} · ${letter}`}
                    sub={RIG_CONSTANTS.sounds[letter]}
                    onClick={() => onSelectPatch({ mouthMode: set, letter })}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {tab === 'eyes' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {eyeOptions.map((eye) => (
            <ThumbTile
              key={eye}
              bundle={bundle}
              profile={profile}
              baseExpr={safeThumbBaseExpr}
              patch={{ ang, eyeR: eye as EyeState, eyeL: eye as EyeState }}
              crop={EYE_CROP}
              label={eye}
              onClick={() => onSelectPatch({ eyeR: eye as EyeState, eyeL: eye as EyeState })}
            />
          ))}
        </div>
      )}

      {tab === 'brows' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          {browOptions.map((brow) => (
            <ThumbTile
              key={brow}
              bundle={bundle}
              profile={profile}
              baseExpr={safeThumbBaseExpr}
              patch={{ ang, browR: brow as BrowState, browL: brow as BrowState }}
              crop={BROW_CROP}
              label={brow}
              onClick={() =>
                onSelectPatch({ browR: brow as BrowState, browL: brow as BrowState })
              }
            />
          ))}
        </div>
      )}

      {tab === 'turn' && (
        <div className="space-y-4">
          <p className="text-xs text-slate-400">
            Inspección comparativa de tus poses clave actuales ({HEAD_ANGLE_LABELS[ang]}) con la expresión activa.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {[-1, -0.5, 0, 0.5, 1].map((yVal) => (
              <ThumbTile
                key={yVal}
                bundle={bundle}
                profile={profile}
                baseExpr={safeThumbBaseExpr}
                patch={{ ...currentExpr, yaw: yVal, pitch: 0 }}
                crop={HEAD_CROP}
                label={`Yaw ${yVal > 0 ? `+${yVal}` : yVal}`}
                sub={yVal === -1 ? 'Extremo −1' : yVal === 1 ? 'Extremo +1' : yVal === 0 ? 'Reposo 0' : 'Interpolado'}
                onClick={() => onSelectPatch({ yaw: yVal, pitch: 0 })}
              />
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[-1, 0, 1].map((pVal) => (
              <ThumbTile
                key={`p-${pVal}`}
                bundle={bundle}
                profile={profile}
                baseExpr={safeThumbBaseExpr}
                patch={{ ...currentExpr, yaw: 0, pitch: pVal }}
                crop={HEAD_CROP}
                label={`Pitch ${pVal > 0 ? `+${pVal}` : pVal}`}
                sub={pVal === -1 ? 'Mirar arriba' : pVal === 1 ? 'Mirar abajo' : 'Reposo 0'}
                onClick={() => onSelectPatch({ yaw: 0, pitch: pVal })}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
