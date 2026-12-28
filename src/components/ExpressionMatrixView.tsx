import {
  Copy,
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
  hasOwnBehindArmAsset,
  inferArmBasePass,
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
import {
  describeBrowMorphology,
  describeEyeMorphology,
  describeMouthMorphology,
  getVariantCustomNote,
} from '../rig/morphologySemantics';
import { CharacterModelSheet } from './CharacterModelSheet';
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
  VariantNoteCategory,
} from '../types/rig';

export type GuideTabId = 'turnaround' | 'body_poses' | 'library' | 'mouths' | 'eyes' | 'brows';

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
  onUpdateVariantAiNote?: (
    category: VariantNoteCategory,
    variantId: string,
    note: string
  ) => void;
  onOpenMontaje?: () => void;
  embeddedTab?: GuideTabId;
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
      className="group flex flex-col items-stretch text-left bg-md-surface-low hover:bg-md-surface-container border border-md-outline-variant hover:border-md-primary/60 rounded-xl overflow-hidden transition-colors cursor-pointer"
    >
      <div className="stage-checker w-full aspect-[4/3] flex items-center justify-center overflow-hidden p-1.5">
        <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
      </div>
      <div className="px-2.5 py-2 border-t border-md-outline-variant">
        <div className="text-xs font-medium text-md-on-surface group-hover:text-md-primary truncate">
          {label}
        </div>
        {sub && (
          <div className="text-[11px] text-md-on-surface-variant font-mono truncate mt-0.5">{sub}</div>
        )}
      </div>
    </button>
  );
}

interface CatalogVariantTileProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  baseExpr: ExpressionState;
  patch: Partial<ExpressionState>;
  crop: { x: number; y: number; w: number; h: number };
  label: string;
  variantId: string;
  noteCategory: VariantNoteCategory;
  inferredHint: string;
  onClick: () => void;
  onSaveNote?: (category: VariantNoteCategory, variantId: string, note: string) => void;
}

function CatalogVariantTile({
  bundle,
  profile,
  baseExpr,
  patch,
  crop,
  label,
  variantId,
  noteCategory,
  inferredHint,
  onClick,
  onSaveNote,
}: CatalogVariantTileProps) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const savedNote = getVariantCustomNote(bundle.rigDefinition, noteCategory, variantId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(savedNote || '');

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    paintRigThumbnail(
      cv,
      bundle,
      { ...baseExpr, yaw: 0, pitch: 0, bodyTurn: 0, ...patch },
      profile,
      crop,
      160
    );
  }, [bundle, profile, baseExpr, patch, crop]);

  const commit = () => {
    onSaveNote?.(noteCategory, variantId, draft);
    setEditing(false);
  };

  return (
    <div className="flex flex-col bg-md-surface-low border border-md-outline-variant hover:border-md-outline rounded-xl overflow-hidden transition-colors">
      <button
        type="button"
        onClick={onClick}
        title="Probar esta variante en Estudio"
        className="group text-left cursor-pointer"
      >
        <div className="stage-checker w-full aspect-[4/3] flex items-center justify-center overflow-hidden p-1.5">
          <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
        </div>
        <div className="px-2.5 pt-2 pb-1 border-t border-md-outline-variant">
          <div className="text-xs font-medium text-md-on-surface group-hover:text-md-primary truncate">
            {label}
          </div>
        </div>
      </button>

      <div className="px-2.5 pb-2 mt-auto space-y-1.5">
        {!editing ? (
          <>
            <p className="text-[10px] text-md-on-surface-variant leading-snug line-clamp-2" title={savedNote || inferredHint}>
              {savedNote ? (
                <span className="text-md-primary font-medium">Nota: </span>
              ) : null}
              {savedNote || inferredHint}
            </p>
            {onSaveNote && (
              <button
                type="button"
                onClick={() => {
                  setDraft(savedNote || '');
                  setEditing(true);
                }}
                className="text-[10px] text-md-on-surface-variant hover:text-md-on-surface underline underline-offset-2 cursor-pointer"
              >
                {savedNote ? 'Editar nota IA' : 'Añadir nota IA'}
              </button>
            )}
          </>
        ) : (
          <div className="space-y-1">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commit();
                if (e.key === 'Escape') setEditing(false);
              }}
              placeholder="Ej: usar en ironía o sospecha"
              className="w-full px-1.5 py-1 text-[11px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
            />
            <div className="flex items-center justify-end gap-1">
              {savedNote && (
                <button
                  type="button"
                  onClick={() => {
                    onSaveNote?.(noteCategory, variantId, '');
                    setDraft('');
                    setEditing(false);
                  }}
                  className="px-1.5 py-0.5 text-[10px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                >
                  Auto
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-1.5 py-0.5 text-[10px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={commit}
                className="px-2 py-0.5 text-[10px] font-medium rounded-md bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer"
              >
                Guardar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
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
    <div className="flex flex-col bg-md-surface-low border border-md-outline-variant hover:border-md-outline rounded-xl overflow-hidden transition-colors">
      <button
        type="button"
        onClick={onOpenInStudio}
        title="Clic para abrir y esculpir esta variante en Estudio"
        className="group text-left cursor-pointer"
      >
        <div className="stage-checker w-full aspect-[4/3] flex items-center justify-center overflow-hidden p-2">
          <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
        </div>
        <div className="px-3 pt-2.5 pb-2 border-t border-md-outline-variant space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-md-on-surface group-hover:text-md-primary truncate">
              {item.name}
            </span>
          </div>
          <div className="text-[11px] text-md-on-surface-variant truncate">
            {GESTURE_CATEGORY_LABEL[item.category]} · {item.patch.mouthChart} ·{' '}
            {GESTURE_DYNAMIC_LABELS[item.entryDynamic]}
          </div>
          <p className="text-[11px] text-md-on-surface-variant/90 line-clamp-1">{item.description}</p>
        </div>
      </button>

      <div className="mt-auto px-2 py-1.5 border-t border-md-outline-variant bg-md-surface-lowest/70 flex items-center gap-1">
        <button
          type="button"
          onClick={onOpenInStudio}
          className="flex-1 py-1 px-2 text-[11px] font-medium rounded-md bg-md-secondary-container hover:brightness-110 text-md-on-secondary-container flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3 h-3" />
          Estudio
        </button>
        <button
          type="button"
          onClick={onDuplicate}
          title="Duplicar como nueva variante"
          className="py-1 px-2 text-[11px] rounded-md hover:bg-md-surface-high text-md-on-surface-variant hover:text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Copy className="w-3 h-3" />
          Variante
        </button>
        <button
          type="button"
          onClick={onEditMeta}
          title="Editar nombre, categoría o descripción"
          className="p-1.5 rounded-md hover:bg-md-surface-high text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
        >
          <Pencil className="w-3 h-3" />
        </button>
        {onDelete && !item.isBuiltIn && (
          <button
            type="button"
            onClick={onDelete}
            title="Eliminar variante personalizada"
            className="p-1.5 rounded-md hover:bg-red-500/15 text-red-700 dark:text-red-300 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        )}
      </div>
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

  const passR = inferArmBasePass(posePatch.armR || pose.armR, armRInfo?.pass);
  const passL = inferArmBasePass(posePatch.armL || pose.armL, armLInfo?.pass);
  const ruleR = resolveArmEffectiveRule(
    bundle.rigDefinition,
    previewAng as CharacterView,
    posePatch.armR || pose.armR,
    armRInfo?.forearmPath,
    passR,
    isBackView,
    hasOwnBehindArmAsset(bundle, previewAng as CharacterView, passR, armRInfo?.layerPaths),
    armRInfo?.upperArmPath,
    'Right',
    armRInfo?.label
  );
  const ruleL = resolveArmEffectiveRule(
    bundle.rigDefinition,
    previewAng as CharacterView,
    posePatch.armL || pose.armL,
    armLInfo?.forearmPath,
    passL,
    isBackView,
    hasOwnBehindArmAsset(bundle, previewAng as CharacterView, passL, armLInfo?.layerPaths),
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
    <div className="flex flex-col bg-md-surface-low border border-md-outline-variant hover:border-md-outline rounded-xl overflow-hidden transition-colors">
      <button
        type="button"
        onClick={onApplyInStudio}
        title="Probar esta pose corporal en Estudio"
        className="group text-left cursor-pointer"
      >
        <div className="stage-checker w-full aspect-[4/3] flex items-center justify-center overflow-hidden p-2">
          <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
        </div>
        <div className="px-3 pt-2.5 pb-2 border-t border-md-outline-variant space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-md-on-surface group-hover:text-md-primary truncate">
              {pose.name}
            </span>
            {!pose.isBuiltIn && (
              <span className="text-[10px] font-mono text-amber-800 dark:text-amber-300 shrink-0">Custom</span>
            )}
          </div>
          <div className="text-[11px] text-md-on-surface-variant truncate">
            {BODY_POSE_CATEGORY_LABEL[pose.category]} · Vistas: {compatibleViewsText}
          </div>
          <p className="text-[11px] text-md-on-surface-variant/90 line-clamp-2">{pose.aiUsageHint}</p>
          <div className="pt-1 border-t border-md-outline-variant/60 space-y-0.5 text-[10px] font-mono text-md-on-surface-variant">
            <div className="truncate">
              <span className="opacity-75">Der:</span> {describeArmRuleShort(ruleR)}
            </div>
            <div className="truncate">
              <span className="opacity-75">Izq:</span> {describeArmRuleShort(ruleL)}
            </div>
          </div>
        </div>
      </button>

      <div className="mt-auto px-2 py-1.5 border-t border-md-outline-variant bg-md-surface-lowest/70 flex items-center gap-1">
        <button
          type="button"
          onClick={onApplyInStudio}
          className="flex-1 py-1 px-2 text-[11px] font-medium rounded-md bg-md-secondary-container hover:brightness-110 text-md-on-secondary-container flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3 h-3" />
          Probar en Estudio
        </button>
        {onDelete && !pose.isBuiltIn && (
          <button
            type="button"
            onClick={onDelete}
            title="Eliminar pose personalizada"
            className="p-1.5 rounded-md hover:bg-red-500/15 text-red-700 dark:text-red-300 cursor-pointer"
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
  onUpdateVariantAiNote,
  onOpenMontaje,
  embeddedTab,
}: ExpressionMatrixViewProps) {
  const [localTab, setLocalTab] = useState<GuideTabId>('turnaround');
  const tab = embeddedTab ?? localTab;
  const setTab = setLocalTab;
  const [catFilter, setCatFilter] = useState<'all' | GestureCategory>('all');
  const [poseCatFilter, setPoseCatFilter] = useState<'all' | BodyPoseCategory>('all');
  const [searchText, setSearchText] = useState('');
  const [previewAng, setPreviewAng] = useState<HeadAngle>(currentExpr.ang);
  const [previewFraming, setPreviewFraming] = useState<'face' | 'bust'>('face');
  const [turnaroundFraming, setTurnaroundFraming] = useState<'full' | 'bust'>('full');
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
    <div className={embeddedTab ? 'space-y-4' : 'max-w-[1320px] mx-auto px-4 lg:px-6 py-6 space-y-5'}>
      {!embeddedTab && (
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-md-outline-variant pb-4">
          <div>
            <h1 className="text-xl font-semibold text-md-on-surface">
              Ficha de Personaje · {bundle.rigDefinition.name || 'Personaje'}
            </h1>
            <p className="text-xs text-md-on-surface-variant mt-1 tabular-nums">
              Turnaround Pose 0 · Poses corporales ({bodyPoses.length}) · Expresiones ({expressionLibrary.length}) · Reglas de brazos ({armRuleEntries.length})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-md-surface-low border border-md-outline-variant rounded-xl">
            {(
              [
                ['turnaround', `Turnaround (${availableAngles.length})`],
                ['body_poses', `Poses Corporales (${bodyPoses.length})`],
                ['library', `Expresiones (${expressionLibrary.length})`],
                ['mouths', 'Bocas'],
                ...(eyeOptions.length > 0 ? ([['eyes', `Ojos (${eyeOptions.length})`]] as const) : []),
                ...(browOptions.length > 0 ? ([['brows', `Cejas (${browOptions.length})`]] as const) : []),
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  tab === id
                    ? 'bg-md-primary text-md-on-primary'
                    : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'turnaround' && (
        <CharacterModelSheet
          bundle={bundle}
          profile={profile}
          bodyPoses={bodyPoses}
          expressionLibrary={expressionLibrary}
          armRulesCount={armRuleEntries.length}
          neutralExpr={neutralTurnaroundExpr}
          onSelectPatch={onSelectPatch}
          onOpenLibraryItemInStudio={onOpenLibraryItemInStudio}
          onOpenMontaje={onOpenMontaje}
        />
      )}

      {tab === 'body_poses' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPoseCatFilter('all')}
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  poseCatFilter === 'all'
                    ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                    : 'border-md-outline-variant bg-md-surface-low text-md-on-surface-variant hover:text-md-on-surface'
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
                    className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      poseCatFilter === catKey
                        ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                        : 'border-md-outline-variant bg-md-surface-low text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    {BODY_POSE_CATEGORY_LABEL[catKey]} ({count})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-0.5 bg-md-surface-low border border-md-outline-variant rounded-lg">
                {availableAngles.map((angOpt) => (
                  <button
                    key={angOpt}
                    type="button"
                    onClick={() => setPreviewAng(angOpt)}
                    className={`px-2 py-1 text-[11px] rounded-md cursor-pointer whitespace-nowrap ${
                      effectivePreviewAng === angOpt
                        ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    {HEAD_ANGLE_LABELS[angOpt]}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-md-surface-low border border-md-outline-variant rounded-lg">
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
                    className={`px-2 py-1 text-[11px] rounded-md cursor-pointer whitespace-nowrap ${
                      turnaroundFraming === fId
                        ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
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
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-md-primary/40 bg-md-secondary-container hover:brightness-110 text-md-on-secondary-container flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Capturar Pose Actual
                </button>
              )}
            </div>
          </div>

          {showNewPoseForm && onSaveBodyPose && (
            <div className="p-4 rounded-xl border border-md-primary/40 bg-md-surface-low space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-md-on-surface">
                  Guardar postura corporal actual de Estudio en la Guía del Personaje
                </span>
                <button
                  type="button"
                  onClick={() => setShowNewPoseForm(false)}
                  className="p-1 text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-md-on-surface-variant">Nombre de pose</span>
                  <input
                    type="text"
                    value={newPoseName}
                    onChange={(e) => setNewPoseName(e.target.value)}
                    placeholder="Ej. Palma Arriba Pensativo"
                    className="w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-md-on-surface-variant">Categoría</span>
                  <select
                    value={newPoseCat}
                    onChange={(e) => setNewPoseCat(e.target.value as BodyPoseCategory)}
                    className="w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                  >
                    {(Object.keys(BODY_POSE_CATEGORY_LABEL) as BodyPoseCategory[]).map((ck) => (
                      <option key={ck} value={ck}>
                        {BODY_POSE_CATEGORY_LABEL[ck]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-md-on-surface-variant">Uso dramático (para Escenas e IA)</span>
                  <input
                    type="text"
                    value={newPoseHint}
                    onChange={(e) => setNewPoseHint(e.target.value)}
                    placeholder="Cuándo usar esta pose corporal…"
                    className="w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCaptureCurrentBodyPose}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer"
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

          <div className="p-4 rounded-xl border border-md-outline-variant bg-md-surface-low space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-md-on-surface">
                <Layers className="w-3.5 h-3.5 text-md-primary" />
                Reglas de Capas de Brazos Configuradas ({armRuleEntries.length})
              </div>
              <span className="text-[11px] text-md-on-surface-variant">
                Edítalas en Estudio → Brazo Der / Brazo Izq → Reglas de Capas del Brazo
              </span>
            </div>

            {armRuleEntries.length === 0 ? (
              <p className="text-xs text-md-on-surface-variant">
                No hay reglas personalizadas todavía: se aplica el orden automático del rig según vista y pose base. Selecciona Brazo Der o Brazo Izq en Estudio para fijar reglas por Forearm (ej. PalmUp = Forearm &gt; Upper) o por vista.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {armRuleEntries.map((r, i) => (
                  <div
                    key={`${r.scope}-${r.target}-${i}`}
                    className="px-3 py-2 rounded-lg border border-md-outline-variant bg-md-surface-lowest flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span className="text-md-primary font-medium">{r.scope}</span>
                      <span className="text-md-on-surface-variant"> · </span>
                      <span className="font-mono text-md-on-surface">{r.target}</span>
                    </div>
                    <span className="font-mono text-md-on-surface-variant truncate">{r.summary}</span>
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
              <Search className="w-3.5 h-3.5 text-md-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar variante (ej. enojo, smirk, duda)…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-0.5 bg-md-surface-low border border-md-outline-variant rounded-lg">
                {availableAngles.map((angOpt) => (
                  <button
                    key={angOpt}
                    type="button"
                    onClick={() => setPreviewAng(angOpt)}
                    className={`px-2 py-1 text-[11px] rounded-md cursor-pointer whitespace-nowrap ${
                      effectivePreviewAng === angOpt
                        ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    {HEAD_ANGLE_LABELS[angOpt]}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-md-surface-low border border-md-outline-variant rounded-lg">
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
                    className={`px-2 py-1 text-[11px] rounded-md cursor-pointer whitespace-nowrap ${
                      previewFraming === fId
                        ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    {fLbl}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onResetDefaultLibrary}
                className="px-2.5 py-1.5 text-[11px] rounded-lg border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-high text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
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
              className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                catFilter === 'all'
                  ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                  : 'border-md-outline-variant bg-md-surface-low text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              Todas ({expressionLibrary.length})
            </button>
            {GESTURE_CATEGORIES.filter((c) => (categoryCounts.get(c.id) ?? 0) > 0).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatFilter(cat.id)}
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  catFilter === cat.id
                    ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                    : 'border-md-outline-variant bg-md-surface-low text-md-on-surface-variant hover:text-md-on-surface'
                }`}
              >
                {cat.label} ({categoryCounts.get(cat.id) ?? 0})
              </button>
            ))}
          </div>

          {editingMeta && (
            <div className="p-4 rounded-xl border border-md-primary/40 bg-md-surface-low space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-md-on-surface">
                  Editar Variante de Biblioteca: {editingMeta.name}
                </div>
                <button
                  type="button"
                  onClick={() => setEditingMeta(null)}
                  className="p-1 text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-md-on-surface-variant">Nombre</span>
                  <input
                    type="text"
                    value={editingMeta.name}
                    onChange={(e) =>
                      setEditingMeta((prev) => (prev ? { ...prev, name: e.target.value } : null))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-md-on-surface-variant">Categoría</span>
                  <select
                    value={editingMeta.category}
                    onChange={(e) =>
                      setEditingMeta((prev) =>
                        prev ? { ...prev, category: e.target.value as GestureCategory } : null
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                  >
                    {GESTURE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-md-on-surface-variant">Mouth Chart</span>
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
                    className="w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                  >
                    {bundle.capabilities.mouthCharts.map((mc) => (
                      <option key={mc} value={mc}>
                        {mc}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-md-on-surface-variant">Dinámica de entrada</span>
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
                    className="w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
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
                  className="flex-1 min-w-[240px] px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      saveMetaEdits();
                      onOpenLibraryItemInStudio(editingMeta);
                    }}
                    className="px-3 py-1.5 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface cursor-pointer"
                  >
                    Guardar y abrir en Estudio
                  </button>
                  <button
                    type="button"
                    onClick={saveMetaEdits}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer"
                  >
                    Guardar cambios
                  </button>
                </div>
              </div>
            </div>
          )}

          {filteredLibrary.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-md-outline-variant bg-md-surface-low text-xs text-md-on-surface-variant">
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
              <h2 className="text-sm font-semibold text-md-on-surface">
                Bocas en Reposo ({restOptions.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {restOptions.map((m) => {
                  const desc = describeMouthMorphology(m);
                  return (
                    <CatalogVariantTile
                      key={m}
                      bundle={bundle}
                      profile={profile}
                      baseExpr={safeThumbBaseExpr}
                      patch={{ ang, mouthMode: 'rest', rest: m }}
                      crop={FACE_CROP}
                      label={formatMouthLabel(m)}
                      variantId={m}
                      noteCategory="restingMouths"
                      inferredHint={desc.hint}
                      onClick={() => onSelectPatch({ mouthMode: 'rest', rest: m })}
                      onSaveNote={onUpdateVariantAiNote}
                    />
                  );
                })}
              </div>
            </section>
          )}

          {caps.mouthCharts.map((set) => (
            <section key={set} className="space-y-3">
              <h2 className="text-sm font-semibold text-md-on-surface">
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
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {eyeOptions.map((eye) => {
            const desc = describeEyeMorphology(eye);
            return (
              <CatalogVariantTile
                key={eye}
                bundle={bundle}
                profile={profile}
                baseExpr={safeThumbBaseExpr}
                patch={{ ang, eyeR: eye as EyeState, eyeL: eye as EyeState }}
                crop={EYE_CROP}
                label={eye}
                variantId={eye}
                noteCategory="eyeStates"
                inferredHint={desc.hint}
                onClick={() => onSelectPatch({ eyeR: eye as EyeState, eyeL: eye as EyeState })}
                onSaveNote={onUpdateVariantAiNote}
              />
            );
          })}
        </div>
      )}

      {tab === 'brows' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {browOptions.map((brow) => {
            const desc = describeBrowMorphology(brow);
            return (
              <CatalogVariantTile
                key={brow}
                bundle={bundle}
                profile={profile}
                baseExpr={safeThumbBaseExpr}
                patch={{ ang, browR: brow as BrowState, browL: brow as BrowState }}
                crop={BROW_CROP}
                label={brow}
                variantId={brow}
                noteCategory="browStates"
                inferredHint={desc.hint}
                onClick={() =>
                  onSelectPatch({ browR: brow as BrowState, browL: brow as BrowState })
                }
                onSaveNote={onUpdateVariantAiNote}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
