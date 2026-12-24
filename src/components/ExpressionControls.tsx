import {
  Activity,
  BookmarkPlus,
  ExternalLink,
  Eye,
  Heart,
  Layers,
  Lock,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Unlock,
  User,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { InfoTip } from './InfoTip';
import {
  ARM_INTENT_LABELS,
  BODY_POSE_CATEGORY_LABEL,
  bodyPoseToExpressionPatch,
  describeArmRuleShort,
  detectArmPoseIntent,
  filterArmPosesForView,
  formatArmPoseLabelClean,
  getArmPerspectiveRole,
  getArmPoseIntentLabel,
  getArmPoseRuleKey,
  isSplitArmPose,
  resolveArmEffectiveRule,
  resolveBodyPoseForView,
  resolveBodyPosesForRig,
  resolveSplitArmPoseId,
  STANDARD_ARM_INTENTS,
} from '../rig/armResolver';
import { formatMouthLabel, HEAD_ANGLE_LABELS, RIG_CONSTANTS } from '../rig/defaultProfiles';
import {
  captureExpressionAsGesture,
  GESTURE_CATEGORIES,
  GESTURE_CATEGORY_LABEL,
  GESTURE_DYNAMIC_LABELS,
  gestureToExpressionPatch,
  inferMouthChartForCategory,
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
import type {
  ArmPoseCode,
  BodyPoseCategory,
  BodyPosePreset,
  BrowState,
  ExpressionState,
  EyeState,
  MouthChartId,
  PupilChoice,
  ReactionFlag,
  RigAssetBundle,
  StandardArmIntent,
  TearLevel,
  VariantAiNotes,
  VariantNoteCategory,
} from '../types/rig';

interface ExpressionControlsProps {
  bundle: RigAssetBundle;
  expr: ExpressionState;
  mode: 'expressions' | 'bodyPhysics';
  expressionLibrary: GestureAction[];
  onChange: (patch: Partial<ExpressionState>) => void;
  onApplyPreset: (patch: Partial<ExpressionState>) => void;
  onSaveToLibrary: (item: GestureAction) => void;
  onSaveBodyPose?: (pose: BodyPosePreset) => void;
  onUpdateArmIntent?: (
    side: 'Right' | 'Left',
    poseId: string,
    intent: StandardArmIntent | undefined,
    label?: string
  ) => void;
  variantAiNotes?: VariantAiNotes;
  onUpdateVariantAiNote?: (
    category: VariantNoteCategory,
    variantId: string,
    note: string
  ) => void;
  onOpenShowcase: () => void;
  onRandomize: () => void;
  onResetExpression: () => void;
  hideLibrarySaver?: boolean;
}

const REACTION_LABELS: Record<ReactionFlag, string> = {
  blush: 'Rubor (Blush)',
  foreheadShadow: 'Sombra Frente',
  sweatDrop: 'Gota Sudor',
  angerVein: 'Vena Enojo',
};

function VariantAiNoteField({
  category,
  variantId,
  inferredHint,
  savedNote,
  onSave,
}: {
  category: VariantNoteCategory;
  variantId: string;
  inferredHint: string;
  savedNote?: string;
  onSave?: (category: VariantNoteCategory, variantId: string, note: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(savedNote ?? '');

  if (!variantId) return null;

  const openEditor = () => {
    setDraft(savedNote ?? '');
    setEditing(true);
  };

  const commitSave = () => {
    if (onSave) {
      onSave(category, variantId, draft);
    }
    setEditing(false);
  };

  return (
    <div className="px-2.5 py-2 rounded-lg border border-md-outline-variant bg-md-surface-lowest space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1 text-[10px] text-md-on-surface-variant">
            <span>
              Uso IA para <span className="font-mono text-md-on-surface">{variantId}</span>
              {savedNote ? ' · Nota personalizada' : ' · Inferencia automática'}
            </span>
            <InfoTip
              title="Nota de uso para Escenas e IA"
              text="Indica en qué emoción o momento dramático conviene usar esta variante. El Director IA en Escenas leerá esta nota para elegirla automáticamente."
            />
          </div>
          <div className="text-[11px] text-md-on-surface leading-snug">
            {savedNote || inferredHint}
          </div>
        </div>
        {onSave && !editing && (
          <button
            type="button"
            onClick={openEditor}
            className="px-2 py-1 text-[10px] font-medium rounded-md border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-high text-md-on-surface cursor-pointer whitespace-nowrap shrink-0"
          >
            {savedNote ? 'Editar nota' : 'Nota IA'}
          </button>
        )}
      </div>
      {editing && onSave && (
        <div className="space-y-1.5 pt-1 border-t border-md-outline-variant">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitSave();
              if (e.key === 'Escape') setEditing(false);
            }}
            placeholder="Ej: Usar para burla contenida o momento incómodo"
            className="w-full px-2 py-1 text-xs bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
          />
          <div className="flex items-center justify-end gap-1.5">
            {savedNote && (
              <button
                type="button"
                onClick={() => {
                  onSave(category, variantId, '');
                  setDraft('');
                  setEditing(false);
                }}
                className="px-2 py-1 text-[10px] rounded border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
              >
                Restaurar auto
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-2 py-1 text-[10px] rounded border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={commitSave}
              className="px-2.5 py-1 text-[10px] font-medium rounded bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer"
            >
              Guardar nota
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ExpressionControls({
  bundle,
  expr,
  mode,
  expressionLibrary,
  onChange,
  onApplyPreset,
  onSaveToLibrary,
  onSaveBodyPose,
  onUpdateArmIntent,
  variantAiNotes,
  onUpdateVariantAiNote,
  onOpenShowcase,
  onRandomize,
  onResetExpression,
  hideLibrarySaver = false,
}: ExpressionControlsProps) {
  const caps = bundle.capabilities;
  const [catFilter, setCatFilter] = useState<'all' | GestureCategory>('all');
  const [showSaver, setShowSaver] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveCategory, setSaveCategory] = useState<GestureCategory>('Enojo');
  const [saveDynamic, setSaveDynamic] = useState<GestureEntryDynamic>('smooth');
  const [saveMouthChart, setSaveMouthChart] = useState<MouthChartId>('Angry');
  const [saveDesc, setSaveDesc] = useState('');
  const [overwriteId, setOverwriteId] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [showBodyPoseSaver, setShowBodyPoseSaver] = useState(false);
  const [bodyPoseName, setBodyPoseName] = useState('');
  const [bodyPoseCat, setBodyPoseCat] = useState<BodyPoseCategory>('confident');
  const [bodyPoseHint, setBodyPoseHint] = useState('');
  const [bodyPoseSavedMsg, setBodyPoseSavedMsg] = useState<string | null>(null);
  const [selectedBodyPoseId, setSelectedBodyPoseId] = useState<string>('pose_idle_neutral');
  const [browsUnlocked, setBrowsUnlocked] = useState(false);
  const [noteEyeSide, setNoteEyeSide] = useState<'L' | 'R'>('L');
  const [noteBrowSide, setNoteBrowSide] = useState<'L' | 'R'>('L');
  const [mobileBodyTab, setMobileBodyTab] = useState<'all' | 'pose' | 'arms' | 'offsets' | 'hair'>('pose');
  const [mobileExprTab, setMobileExprTab] = useState<
    'all' | 'presets' | 'eyes' | 'brows' | 'mouth' | 'reactions'
  >('presets');

  const activeCategories = useMemo(() => {
    const present = new Set(expressionLibrary.map((g) => g.category));
    return GESTURE_CATEGORIES.filter((c) => present.has(c.id));
  }, [expressionLibrary]);

  const visiblePresets = useMemo(
    () =>
      catFilter === 'all'
        ? expressionLibrary
        : expressionLibrary.filter((g) => g.category === catFilter),
    [expressionLibrary, catFilter]
  );

  const handleOpenSaver = () => {
    const initialCat: GestureCategory = catFilter === 'all' ? 'Personalizado' : catFilter;
    setSaveCategory(initialCat);
    setSaveMouthChart(
      expr.mouthMode !== 'rest' ? expr.mouthMode : inferMouthChartForCategory(initialCat)
    );
    setSaveName('');
    setSaveDesc('');
    setOverwriteId('');
    setShowSaver((v) => !v);
  };

  const handleConfirmSave = () => {
    const existing = overwriteId
      ? expressionLibrary.find((g) => g.id === overwriteId)
      : undefined;
    const finalName = saveName.trim() || existing?.name || `Variante ${expressionLibrary.length + 1}`;
    const item = captureExpressionAsGesture(expr, finalName, saveCategory, {
      id: existing?.id,
      isBuiltIn: existing?.isBuiltIn ?? false,
      description: saveDesc.trim() || existing?.description,
      entryDynamic: saveDynamic,
      mouthChart: saveMouthChart,
    });
    onSaveToLibrary(item);
    setShowSaver(false);
    setSavedNotice(`"${item.name}" guardada en Biblioteca (${GESTURE_CATEGORY_LABEL[item.category]}).`);
    setTimeout(() => setSavedNotice(null), 3200);
  };

  const roleR = getArmPerspectiveRole(expr.ang, 'Right');
  const roleL = getArmPerspectiveRole(expr.ang, 'Left');

  const formatArmOptionWithIntent = (a: (typeof caps.armPosesRight)[number]) => {
    const clean = formatArmPoseLabelClean(a);
    const intentLabel = getArmPoseIntentLabel(a, bundle.rigDefinition);
    return intentLabel && !clean.toLowerCase().includes(intentLabel.toLowerCase())
      ? `${clean} · [${intentLabel}]`
      : clean;
  };

  const formatArmOptionLabel = (a: (typeof caps.armPosesRight)[number]) =>
    `${a.pass === 'Behind' ? 'Detrás (Under)' : 'Delante (Over)'} · ${formatArmOptionWithIntent(a)}`;

  const rightArmList = filterArmPosesForView(caps, 'Right', expr.ang);
  const leftArmList = filterArmPosesForView(caps, 'Left', expr.ang);

  const renderArmOptions = (
    list: typeof caps.armPosesRight,
    passFilter: 'Behind' | 'Front' | null
  ) => {
    if (list.length === 0) {
      return RIG_CONSTANTS.armOptions.map(([id, label]) => (
        <option key={id} value={id}>
          {label}
        </option>
      ));
    }
    if (passFilter) {
      return list.map((a) => (
        <option key={a.id} value={a.id}>
          {formatArmOptionWithIntent(a)}
        </option>
      ));
    }
    const underList = list.filter((a) => a.pass === 'Behind');
    const overList = list.filter((a) => a.pass === 'Front');
    return (
      <>
        {underList.length > 0 && (
          <optgroup label="Detrás del torso (Under)">
            {underList.map((a) => (
              <option key={a.id} value={a.id}>
                {formatArmOptionWithIntent(a)}
              </option>
            ))}
          </optgroup>
        )}
        {overList.length > 0 && (
          <optgroup label="Delante del torso (Over · Apoyo)">
            {overList.map((a) => (
              <option key={a.id} value={a.id}>
                {formatArmOptionWithIntent(a)}
              </option>
            ))}
          </optgroup>
        )}
        {underList.length === 0 &&
          overList.length === 0 &&
          list.map((a) => (
            <option key={a.id} value={a.id}>
              {formatArmOptionLabel(a)}
            </option>
          ))}
      </>
    );
  };

  const showArmsSection =
    caps.armPosesRight.length > 0 ||
    caps.armPosesLeft.length > 0 ||
    bundle.rigDefinition.rigMode === 'aren_legacy';
  const showLegsOption = caps.availableBodySlots.includes('legs');
  const showHairInertia =
    caps.availableHeadSlots.includes('frontHair') ||
    caps.availableHeadSlots.includes('backHair');

  if (mode === 'bodyPhysics') {
    const bodyPoses = resolveBodyPosesForRig(bundle.rigDefinition, caps);
    const activeBodyPose =
      bodyPoses.find((bp) => bp.id === selectedBodyPoseId) ||
      bodyPoses.find((bp) => {
        const rv = resolveBodyPoseForView(bp, expr.ang);
        return rv.armR === expr.armR && rv.armL === expr.armL;
      }) ||
      bodyPoses[0];

    const armInfoR = caps.armPosesRight.find((a) => a.id === expr.armR);
    const armInfoL = caps.armPosesLeft.find((a) => a.id === expr.armL);
    const isBackView = expr.ang === 'back34' || expr.ang === 'back0';
    const ruleR = resolveArmEffectiveRule(
      bundle.rigDefinition,
      expr.ang,
      expr.armR,
      armInfoR?.forearmPath,
      armInfoR?.pass || 'Front',
      isBackView,
      false,
      armInfoR?.upperArmPath,
      'Right',
      armInfoR?.label
    );
    const ruleL = resolveArmEffectiveRule(
      bundle.rigDefinition,
      expr.ang,
      expr.armL,
      armInfoL?.forearmPath,
      armInfoL?.pass || 'Front',
      isBackView,
      false,
      armInfoL?.upperArmPath,
      'Left',
      armInfoL?.label
    );

    const buildCurrentViewOverride = () => ({
      armR: expr.armR,
      armL: expr.armL,
      forearmRotR: expr.forearmRotR,
      forearmRotL: expr.forearmRotL,
      ...(caps.handsRight.length > 0 ? { handR: expr.handR } : {}),
      ...(caps.handsLeft.length > 0 ? { handL: expr.handL } : {}),
      bodyTurn: expr.bodyTurn,
      bodyDy: expr.bodyDy,
      bodySquashX: expr.bodySquashX,
      bodySquashY: expr.bodySquashY,
      legsMode: expr.legsMode,
    });

    const handleUpdateActiveBodyPoseForView = () => {
      if (!onSaveBodyPose || !activeBodyPose) return;
      const viewOverride = buildCurrentViewOverride();
      const updatedPose: BodyPosePreset = {
        ...activeBodyPose,
        byView: {
          ...(activeBodyPose.byView || {}),
          [expr.ang]: viewOverride,
        },
        ...(activeBodyPose.allowedViews.includes(expr.ang)
          ? {}
          : { allowedViews: [...activeBodyPose.allowedViews, expr.ang] }),
      };
      onSaveBodyPose(updatedPose);
      setBodyPoseSavedMsg(
        `«${activeBodyPose.name}» actualizada solo para ${HEAD_ANGLE_LABELS[expr.ang]}.`
      );
      setTimeout(() => setBodyPoseSavedMsg(null), 3000);
    };

    const handleSaveNewBodyPose = () => {
      if (!onSaveBodyPose) return;
      const cleanName = bodyPoseName.trim() || `Postura ${bodyPoses.length + 1}`;
      const viewOverride = buildCurrentViewOverride();
      const newPose: BodyPosePreset = {
        id: `pose_custom_${Date.now()}`,
        name: cleanName,
        category: bodyPoseCat,
        isBuiltIn: false,
        armR: expr.armR,
        armL: expr.armL,
        forearmRotR: expr.forearmRotR,
        forearmRotL: expr.forearmRotL,
        ...(caps.handsRight.length > 0 ? { handR: expr.handR } : {}),
        ...(caps.handsLeft.length > 0 ? { handL: expr.handL } : {}),
        bodyTurn: expr.bodyTurn,
        bodyDy: expr.bodyDy,
        bodySquashX: expr.bodySquashX,
        bodySquashY: expr.bodySquashY,
        legsMode: expr.legsMode,
        byView: {
          [expr.ang]: viewOverride,
        },
        allowedViews:
          bundle.capabilities.detectedViews && bundle.capabilities.detectedViews.length > 0
            ? bundle.capabilities.detectedViews
            : [expr.ang],
        aiUsageHint:
          bodyPoseHint.trim() ||
          `Postura corporal "${cleanName}" configurada en Estudio (${HEAD_ANGLE_LABELS[expr.ang]}).`,
      };
      onSaveBodyPose(newPose);
      setSelectedBodyPoseId(newPose.id);
      setShowBodyPoseSaver(false);
      setBodyPoseName('');
      setBodyPoseHint('');
      setBodyPoseSavedMsg(`Postura "${cleanName}" creada para ${HEAD_ANGLE_LABELS[expr.ang]}.`);
      setTimeout(() => setBodyPoseSavedMsg(null), 3000);
    };

    const armBlocks: Array<{
      side: 'Right' | 'Left';
      role: typeof roleR;
      list: typeof rightArmList;
      code: ArmPoseCode;
      rule: typeof ruleR;
      hasSplit: boolean;
      hands: string[];
      forearmRot: number;
      handValue: string | undefined;
    }> = [
      {
        side: 'Right',
        role: roleR,
        list: rightArmList,
        code: expr.armR,
        rule: ruleR,
        hasSplit: caps.hasSplitArmsRight,
        hands: caps.handsRight,
        forearmRot: expr.forearmRotR ?? 0,
        handValue: expr.handR,
      },
      {
        side: 'Left',
        role: roleL,
        list: leftArmList,
        code: expr.armL,
        rule: ruleL,
        hasSplit: caps.hasSplitArmsLeft,
        hands: caps.handsLeft,
        forearmRot: expr.forearmRotL ?? 0,
        handValue: expr.handL,
      },
    ];

    // En 3/4 y back34 mostrar primero Brazo Cercano (Over) para mayor claridad
    const orderedArmBlocks =
      expr.ang === 'q3' || expr.ang === 'back34'
        ? [...armBlocks].sort((a, b) => (a.role.role === 'near' ? -1 : b.role.role === 'near' ? 1 : 0))
        : armBlocks;

    return (
      <div className="space-y-4 pb-20 lg:pb-0">
        {/* Editable Per-View Body Pose Presets */}
        {showArmsSection && (
          <div
            className={`${
              mobileBodyTab === 'all' || mobileBodyTab === 'pose' ? 'block' : 'hidden'
            } lg:block space-y-2 pb-3 border-b border-md-outline-variant`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-medium text-md-on-surface truncate">
                  Poses Corporales Base
                </span>
                <InfoTip
                  title="Poses Corporales Base"
                  text="Plantillas reutilizables de brazos y manos por vista (el punto verde indica una calibración guardada en este ángulo) disponibles luego en Escenas."
                />
                <span className="px-1.5 py-0.5 rounded bg-md-secondary-container border border-md-primary/35 text-[9px] font-mono text-md-on-secondary-container shrink-0">
                  {HEAD_ANGLE_LABELS[expr.ang]}
                </span>
              </div>
              {onSaveBodyPose && !hideLibrarySaver && (
                <button
                  type="button"
                  onClick={() => setShowBodyPoseSaver((v) => !v)}
                  className="text-[11px] text-md-primary hover:underline cursor-pointer whitespace-nowrap"
                >
                  {showBodyPoseSaver ? 'Cerrar' : '+ Nueva'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {bodyPoses.map((bp) => {
                const isSelected = activeBodyPose?.id === bp.id;
                const hasViewEdit = Boolean(bp.byView?.[expr.ang]);
                return (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => {
                      setSelectedBodyPoseId(bp.id);
                      onApplyPreset(
                        bodyPoseToExpressionPatch(bp, caps, bundle.rigDefinition, expr.ang)
                      );
                    }}
                    title={bp.aiUsageHint}
                    className={`px-2 py-1.5 text-left rounded-lg border text-[11px] transition-colors cursor-pointer flex items-center justify-between gap-1 ${
                      isSelected
                        ? 'border-md-primary/70 bg-md-secondary-container text-md-on-secondary-container font-medium'
                        : 'border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    <span className="truncate">{bp.name}</span>
                    {hasViewEdit && (
                      <span
                        title={`Editada en ${HEAD_ANGLE_LABELS[expr.ang]}`}
                        className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 shrink-0"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {onSaveBodyPose && !hideLibrarySaver && activeBodyPose && (
              <div className="space-y-1 pt-0.5">
                <button
                  type="button"
                  onClick={handleUpdateActiveBodyPoseForView}
                  className="w-full px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary transition-all cursor-pointer truncate"
                >
                  Guardar cambios en «{activeBodyPose.name}» ({HEAD_ANGLE_LABELS[expr.ang]})
                </button>
                <p className="text-[10px] text-md-on-surface-variant">
                  Ajusta brazos o manos abajo y guarda para actualizar esta postura en la vista actual.
                </p>
              </div>
            )}

            {bodyPoseSavedMsg && (
              <div className="text-[11px] text-emerald-800 dark:text-emerald-200 bg-emerald-500/12 border border-emerald-600/35 dark:border-emerald-500/35 rounded-lg px-2 py-1">
                {bodyPoseSavedMsg}
              </div>
            )}

            {showBodyPoseSaver && onSaveBodyPose && (
              <div className="p-2.5 rounded-xl bg-md-surface-lowest border border-md-outline-variant space-y-2">
                <input
                  type="text"
                  value={bodyPoseName}
                  onChange={(e) => setBodyPoseName(e.target.value)}
                  placeholder="Nombre (ej. Brazos en cintura altivo)"
                  className="w-full px-2 py-1 text-xs bg-md-surface-low border border-md-outline-variant rounded-lg text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={bodyPoseCat}
                    onChange={(e) => setBodyPoseCat(e.target.value as BodyPoseCategory)}
                    className="px-2 py-1 text-xs bg-md-surface-low border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                  >
                    {(Object.keys(BODY_POSE_CATEGORY_LABEL) as BodyPoseCategory[]).map((c) => (
                      <option key={c} value={c}>
                        {BODY_POSE_CATEGORY_LABEL[c]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleSaveNewBodyPose}
                    className="px-2 py-1 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer"
                  >
                    Crear Pose
                  </button>
                </div>
                <input
                  type="text"
                  value={bodyPoseHint}
                  onChange={(e) => setBodyPoseHint(e.target.value)}
                  placeholder="Cuándo usarla (nota para Escenas / IA)…"
                  className="w-full px-2 py-1 text-[11px] bg-md-surface-low border border-md-outline-variant rounded-lg text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                />
              </div>
            )}
          </div>
        )}

        {/* Arms for Full-Body Scene Posture Composition */}
        {(showArmsSection || showLegsOption) && (
          <div
            className={`${
              mobileBodyTab === 'all' || mobileBodyTab === 'arms' ? 'block' : 'hidden'
            } lg:block space-y-2.5 pb-3 border-b border-md-outline-variant`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-md-on-surface">
                Brazos de la Postura
              </span>
              <span className="text-[10px] text-md-on-surface-variant">
                {expr.ang === 'q3' || expr.ang === 'back34'
                  ? 'Por cercanía · calibración en lista Z'
                  : 'Under = detrás · Over = apoyo'}
              </span>
            </div>

            <div className="space-y-2.5">
              {orderedArmBlocks.map((arm) => {
                const showThisArm =
                  arm.list.length > 0 || bundle.rigDefinition.rigMode === 'aren_legacy';
                if (!showThisArm) return null;
                const isRight = arm.side === 'Right';
                return (
                  <div key={arm.side} className="space-y-1.5">
                    <label className="block space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-md-on-surface font-medium truncate">
                          {arm.role.label}
                        </span>
                        <span className="text-[10px] text-md-on-surface-variant font-mono truncate">
                          {arm.role.passFilter
                            ? arm.role.hint
                            : describeArmRuleShort(arm.rule)}
                        </span>
                      </div>
                      <select
                        value={arm.code}
                        onChange={(e) =>
                          onChange(
                            isRight
                              ? { armR: e.target.value as ArmPoseCode }
                              : { armL: e.target.value as ArmPoseCode }
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                      >
                        {renderArmOptions(arm.list, arm.role.passFilter)}
                      </select>
                    </label>

                    {onUpdateArmIntent && (() => {
                      const activePose = (isRight ? caps.armPosesRight : caps.armPosesLeft).find(
                        (a) => a.id === arm.code
                      );
                      if (!activePose) return null;
                      const override =
                        bundle.rigDefinition.armPoseIntents?.[getArmPoseRuleKey(arm.side, activePose.id)];
                      const currentIntent = override?.intent ?? detectArmPoseIntent(activePose);
                      return (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 text-[10px]">
                            <span className="inline-flex items-center gap-1 text-md-on-surface-variant shrink-0">
                              Intención:
                              <InfoTip
                                title="Intención estándar de brazo"
                                text="Etiqueta semántica compartida entre personajes (ej. Reposo, Señalar, Pensativo) para que las escenas y gestos elijan la pose equivalente correcta aunque el PSD use nombres distintos."
                              />
                            </span>
                            <select
                              value={currentIntent || ''}
                              onChange={(e) => {
                                const nextIntent = (e.target.value || undefined) as
                                  | StandardArmIntent
                                  | undefined;
                                onUpdateArmIntent(arm.side, activePose.id, nextIntent, override?.label);
                              }}
                              className="px-1.5 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                            >
                              <option value="">Sin etiqueta</option>
                              {STANDARD_ARM_INTENTS.map((i) => (
                                <option key={i} value={i}>
                                  {ARM_INTENT_LABELS[i]}
                                </option>
                              ))}
                            </select>
                            {currentIntent && (
                              <input
                                type="text"
                                value={override?.label ?? ''}
                                placeholder={ARM_INTENT_LABELS[currentIntent]}
                                onChange={(e) =>
                                  onUpdateArmIntent(
                                    arm.side,
                                    activePose.id,
                                    currentIntent,
                                    e.target.value
                                  )
                                }
                                title="Etiqueta editable para esta intención en este personaje"
                                className="flex-1 min-w-0 px-1.5 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                              />
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {(arm.hasSplit || arm.hands.length > 0) && (
                      <div className="p-2 rounded-lg border border-md-outline-variant bg-md-surface-lowest space-y-2">
                        {arm.hasSplit && (
                          <label className="block space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-md-on-surface">
                                Codo {arm.role.role === 'near' ? 'Cercano' : arm.role.role === 'far' ? 'Lejano' : isRight ? 'Derecho' : 'Izquierdo'}
                              </span>
                              <span className="font-mono tabular-nums text-md-primary">
                                {arm.forearmRot}°
                              </span>
                            </div>
                            <input
                              type="range"
                              min={arm.rule.forearmRotMinDeg ?? -90}
                              max={arm.rule.forearmRotMaxDeg ?? 90}
                              step={1}
                              value={arm.forearmRot}
                              onChange={(e) => {
                                const splitId =
                                  resolveSplitArmPoseId(
                                    caps,
                                    arm.side,
                                    arm.code,
                                    arm.role.passFilter || 'Front'
                                  ) || arm.code;
                                const val = parseFloat(e.target.value);
                                onChange(
                                  isRight
                                    ? { armR: splitId, forearmRotR: val }
                                    : { armL: splitId, forearmRotL: val }
                                );
                              }}
                              className="studio-slider"
                            />
                          </label>
                        )}
                        {arm.hands.length > 0 && (
                          <label className="block space-y-1">
                            <span className="text-[11px] text-md-on-surface-variant">
                              Mano {isRight ? 'Derecha' : 'Izquierda'} (PSD)
                            </span>
                            <select
                              value={
                                isSplitArmPose(caps, arm.side, arm.code)
                                  ? arm.handValue || arm.hands[0]
                                  : arm.handValue || ''
                              }
                              onChange={(e) =>
                                onChange(
                                  isRight
                                    ? { handR: e.target.value || undefined }
                                    : { handL: e.target.value || undefined }
                                )
                              }
                              className="w-full px-2 py-1 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                            >
                              {!isSplitArmPose(caps, arm.side, arm.code) && (
                                <option value="">Integrada en dibujo de brazo</option>
                              )}
                              {arm.hands.map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {showLegsOption && (
                <div className="space-y-1 pt-1">
                  <span className="text-[11px] text-md-on-surface-variant">Piernas</span>
                  <div className="flex flex-wrap gap-1 p-1 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                    {(
                      [
                        { id: 'auto' as const, lbl: 'Auto', show: true },
                        { id: 'front' as const, lbl: 'Frontal 0', show: true },
                        { id: 'q3' as const, lbl: '3/4', show: true },
                        { id: 'side' as const, lbl: 'Perfil 90°', show: caps.hasLegsSide },
                        {
                          id: 'back34' as const,
                          lbl: 'Esp. 3/4',
                          show: Boolean(bundle.nodes['Body/Legs-Back-3Q'] || bundle.nodes['Back34/Body/Legs-Back-3Q']),
                        },
                        {
                          id: 'back0' as const,
                          lbl: 'Esp. 0',
                          show: Boolean(bundle.nodes['Body/Legs-Back-0'] || bundle.nodes['Back0/Body/Legs-Back-0']),
                        },
                      ] as const
                    )
                      .filter((o) => o.show)
                      .map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChange({ legsMode: opt.id })}
                          className={`flex-1 min-w-[60px] py-1 px-1.5 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            expr.legsMode === opt.id || (opt.id === 'q3' && expr.legsMode === 'side' && !caps.hasLegsSide)
                              ? 'bg-md-primary text-md-on-primary font-medium'
                              : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/60'
                          }`}
                        >
                          {opt.lbl}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Neck & Body Offsets */}
        <div
          className={`${
            mobileBodyTab === 'all' || mobileBodyTab === 'offsets' ? 'block' : 'hidden'
          } lg:block space-y-3 pb-3 border-b border-md-outline-variant`}
        >
          <div className="text-xs font-medium text-md-on-surface">Cuello, Torso y Sombra</div>

          <label className="block space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-md-on-surface">Gesto de cuello</span>
              <span className="font-mono tabular-nums text-md-on-surface-variant">{expr.neck.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={expr.neck}
              onChange={(e) => onChange({ neck: parseFloat(e.target.value) })}
              className="studio-slider"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-md-on-surface">Sombra del torso (X)</span>
              <span className="font-mono tabular-nums text-md-on-surface-variant">
                {expr.tsh !== null
                  ? `${expr.tsh}px`
                  : expr.ang === 'fr' || expr.ang === 'back0'
                    ? '0px (Auto)'
                    : '-80px (Auto)'}
              </span>
            </div>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={expr.tsh ?? (expr.ang === 'fr' || expr.ang === 'back0' ? 0 : -80)}
              onChange={(e) => onChange({ tsh: parseFloat(e.target.value) })}
              className="studio-slider"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-md-on-surface">Rebote vertical del cuerpo (Dy)</span>
              <span className="font-mono tabular-nums text-md-on-surface-variant">{expr.bodyDy}px</span>
            </div>
            <input
              type="range"
              min={-30}
              max={30}
              step={1}
              value={expr.bodyDy}
              onChange={(e) => onChange({ bodyDy: parseFloat(e.target.value) })}
              className="studio-slider"
            />
          </label>

          <label className="flex items-center gap-2 text-xs text-md-on-surface cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={expr.shadowFollow}
              onChange={(e) => onChange({ shadowFollow: e.target.checked })}
              className="accent-md-primary"
            />
            Sombra del cuello sigue a la cabeza
          </label>
        </div>

        {/* Hair Spring */}
        {showHairInertia && (
          <div
            className={`${
              mobileBodyTab === 'all' || mobileBodyTab === 'hair' ? 'block' : 'hidden'
            } lg:block space-y-3`}
          >
            <div className="text-xs font-medium text-md-on-surface">Inercia del Cabello (Secundario)</div>
            <label className="block space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-md-on-surface">Sacudida del pelo X</span>
                <span className="font-mono tabular-nums text-md-on-surface-variant">{expr.hairX.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={expr.hairX}
                onChange={(e) => onChange({ hairX: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-md-on-surface">Sacudida del pelo Y</span>
                <span className="font-mono tabular-nums text-md-on-surface-variant">{expr.hairY.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={expr.hairY}
                onChange={(e) => onChange({ hairY: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </label>

            {caps.hasCloak && (
              <div className="pt-2 border-t border-md-outline-variant space-y-2.5">
                <div className="text-xs font-medium text-md-on-surface">Capa / Chaqueta (Secondary/Cloak)</div>
                <label className="block space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-md-on-surface">Ondeo horizontal</span>
                    <span className="font-mono tabular-nums text-md-on-surface-variant">
                      {(expr.cloakX ?? 0).toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={expr.cloakX ?? 0}
                    onChange={(e) => onChange({ cloakX: parseFloat(e.target.value) })}
                    className="studio-slider"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-md-on-surface">Ondeo vertical</span>
                    <span className="font-mono tabular-nums text-md-on-surface-variant">
                      {(expr.cloakY ?? 0).toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={expr.cloakY ?? 0}
                    onChange={(e) => onChange({ cloakY: parseFloat(e.target.value) })}
                    className="studio-slider"
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {/* Material 3 Bottom Navigation Bar for Posturas (< lg) */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-md-outline-variant bg-md-surface-container/95 backdrop-blur-md pb-safe">
          <div className="flex items-center justify-between gap-1 px-1.5 h-14 overflow-x-auto no-scrollbar">
            {(
              [
                showArmsSection ? { id: 'pose' as const, label: 'Postura', Icon: User } : null,
                showArmsSection || showLegsOption
                  ? { id: 'arms' as const, label: 'Brazos', Icon: Activity }
                  : null,
                { id: 'offsets' as const, label: 'Offsets', Icon: SlidersHorizontal },
                showHairInertia ? { id: 'hair' as const, label: 'Cabello', Icon: Sparkles } : null,
                { id: 'all' as const, label: 'Todo', Icon: Layers },
              ].filter(Boolean) as Array<{
                id: typeof mobileBodyTab;
                label: string;
                Icon: React.ComponentType<{ className?: string }>;
              }>
            ).map(({ id, label, Icon }) => {
              const active = mobileBodyTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMobileBodyTab(id)}
                  className={`min-w-[50px] min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[10px] transition-colors cursor-pointer shrink-0 ${
                    active ? 'text-md-on-surface font-semibold' : 'text-md-on-surface-variant'
                  }`}
                >
                  <span
                    className={`px-3 py-0.5 rounded-full transition-colors ${
                      active
                        ? 'bg-md-secondary-container text-md-on-secondary-container'
                        : 'bg-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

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

  const isBackView = expr.ang === 'back34' || expr.ang === 'back0';

  return (
    <div className="space-y-4 pb-20 lg:pb-0">
      {/* Presets Compartidos + Creador de Variantes */}
      <div
        className={`${
          isBackView || mobileExprTab === 'all' || mobileExprTab === 'presets' ? 'block' : 'hidden'
        } lg:block space-y-2.5 pb-3 border-b border-md-outline-variant`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-md-on-surface">Biblioteca de Expresiones</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRandomize}
              className="text-[11px] text-md-primary hover:underline cursor-pointer"
            >
              Aleatorio
            </button>
            <button
              type="button"
              onClick={onResetExpression}
              className="text-[11px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
            >
              Neutro
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as 'all' | GestureCategory)}
            className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
          >
            <option value="all">Todas las categorías ({expressionLibrary.length})</option>
            {activeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          {!hideLibrarySaver && (
            <>
              <button
                type="button"
                onClick={handleOpenSaver}
                className={`px-2 py-1 text-[11px] font-medium rounded-lg border flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  showSaver
                    ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                    : 'border-md-primary/40 bg-md-secondary-container/60 hover:bg-md-secondary-container text-md-on-secondary-container'
                }`}
              >
                <BookmarkPlus className="w-3 h-3" />
                Guardar variante
              </button>
              <button
                type="button"
                onClick={onOpenShowcase}
                title="Ver todas las variantes en el Showcase de Expresiones"
                className="p-1 rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface cursor-pointer shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>

        {savedNotice && (
          <div className="px-2.5 py-1.5 rounded-lg border border-emerald-600/35 dark:border-emerald-500/40 bg-emerald-500/12 text-[11px] text-emerald-800 dark:text-emerald-200">
            {savedNotice}
          </div>
        )}

        {showSaver && (
          <div className="p-2.5 rounded-xl border border-md-outline-variant bg-md-surface-lowest space-y-2">
            <div className="text-[11px] font-medium text-md-on-surface">
              Guardar pose actual (ojos, cejas, boca, brazos) sin vista fija
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="col-span-2 space-y-0.5">
                <span className="text-[10px] text-md-on-surface-variant">Nombre de la variante</span>
                <input
                  type="text"
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  placeholder="Ej: Enojo frío, Duda sarcástica…"
                  className="w-full px-2 py-1 text-xs bg-md-surface-low border border-md-outline-variant rounded-lg text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                />
              </label>

              <label className="space-y-0.5">
                <span className="text-[10px] text-md-on-surface-variant">Categoría</span>
                <select
                  value={saveCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value as GestureCategory;
                    setSaveCategory(nextCat);
                    if (expr.mouthMode === 'rest') {
                      setSaveMouthChart(inferMouthChartForCategory(nextCat));
                    }
                  }}
                  className="w-full px-2 py-1 text-[11px] bg-md-surface-low border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                >
                  {GESTURE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-0.5">
                <span className="text-[10px] text-md-on-surface-variant">Mouth Chart al hablar</span>
                <select
                  value={saveMouthChart}
                  onChange={(e) => setSaveMouthChart(e.target.value as MouthChartId)}
                  className="w-full px-2 py-1 text-[11px] bg-md-surface-low border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                >
                  {caps.mouthCharts.map((mc) => (
                    <option key={mc} value={mc}>
                      {mc}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-0.5">
                <span className="text-[10px] text-md-on-surface-variant">Dinámica en Escenas</span>
                <select
                  value={saveDynamic}
                  onChange={(e) => setSaveDynamic(e.target.value as GestureEntryDynamic)}
                  className="w-full px-2 py-1 text-[11px] bg-md-surface-low border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                >
                  {(Object.keys(GESTURE_DYNAMIC_LABELS) as GestureEntryDynamic[]).map((d) => (
                    <option key={d} value={d}>
                      {GESTURE_DYNAMIC_LABELS[d]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-0.5">
                <span className="text-[10px] text-md-on-surface-variant">Destino</span>
                <select
                  value={overwriteId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setOverwriteId(id);
                    const found = expressionLibrary.find((g) => g.id === id);
                    if (found) {
                      setSaveName(found.name);
                      setSaveCategory(found.category);
                      setSaveDynamic(found.entryDynamic);
                    }
                  }}
                  className="w-full px-2 py-1 text-[11px] bg-md-surface-low border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                >
                  <option value="">+ Crear nueva variante</option>
                  {expressionLibrary.map((g) => (
                    <option key={g.id} value={g.id}>
                      Sobrescribir: {g.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSaver(false)}
                className="px-2.5 py-1 text-[11px] rounded-lg border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmSave}
                className="px-3 py-1 text-[11px] font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer"
              >
                Guardar en Biblioteca
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto studio-scroll pr-0.5">
          {visiblePresets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                onApplyPreset(
                  gestureToExpressionPatch(p, caps, expr.ang, bundle.rigDefinition)
                )
              }
              title={`${GESTURE_CATEGORY_LABEL[p.category]} · ${p.description}`}
              className="px-2 py-1 text-[11px] rounded-lg bg-md-surface-lowest hover:bg-md-surface-high border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface transition-colors cursor-pointer"
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>

      {/* View-specific note when Back views omit facial anatomy */}
      {(expr.ang === 'back34' || expr.ang === 'back0') ? (
        <div className="p-3 rounded-lg border border-md-outline-variant bg-md-surface-lowest text-xs text-md-on-surface-variant leading-relaxed">
          Vista trasera ({expr.ang === 'back0' ? 'Espalda 0' : 'Espalda 3/4'}): ojos, cejas, nariz y boca están desactivados por regla anatómica. Cambia a Frontal, 3/4 o Perfil para editar expresiones faciales.
        </div>
      ) : (
        <>
          {/* Optional Anime Reactions (only shown if PSD contains Reactions/*) */}
          {caps.reactions.length > 0 && (
            <div
              className={`${
                mobileExprTab === 'all' || mobileExprTab === 'reactions' ? 'block' : 'hidden'
              } lg:block space-y-2 pb-3 border-b border-md-outline-variant`}
            >
              <div className="text-xs font-medium text-md-on-surface">Reacciones Faciales (PSD)</div>
              <div className="flex flex-wrap gap-1.5">
                {caps.reactions.map((flag) => {
                  const active = Boolean(expr.reactions?.[flag]);
                  return (
                    <button
                      key={flag}
                      type="button"
                      onClick={() =>
                        onChange({
                          reactions: { ...expr.reactions, [flag]: !active },
                        })
                      }
                      className={`px-2 py-1 text-[11px] rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                          : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                      }`}
                    >
                      {REACTION_LABELS[flag]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Eyes & Pupils (Hidden in Back views; Single Eye in Profile; Anatomical L/R in Frontal; Near/Far in 3/4) */}
          {eyeOptions.length > 0 && (
            <div
              className={`${
                mobileExprTab === 'all' || mobileExprTab === 'eyes' ? 'block' : 'hidden'
              } lg:block space-y-2.5 pb-3 border-b border-md-outline-variant`}
            >
              <div className="flex items-center justify-between text-xs font-medium text-md-on-surface">
                <span>Ojos y Pupilas ({eyeOptions.length})</span>
                <span className="text-[11px] font-normal text-md-on-surface-variant">
                  {expr.ang === 'fr'
                    ? 'Simetría Frontal (Izq/Der)'
                    : expr.ang === 'profile'
                      ? 'Perfil (1 ojo)'
                      : expr.flipX
                        ? '3/4 Inv. (Der cercano)'
                        : '3/4 (Izq cercano · Der lejano)'}
                </span>
              </div>

              {expr.ang === 'profile' ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant">Ojo de Perfil</span>
                    <select
                      value={expr.eyeL}
                      onChange={(e) => {
                        const val = e.target.value as EyeState;
                        onChange({ eyeL: val, eyeR: val });
                      }}
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      {eyeOptions.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant">Pupila de Perfil</span>
                    <select
                      value={expr.pupL}
                      onChange={(e) => {
                        const val = e.target.value as PupilChoice;
                        onChange({ pupL: val, pupR: val });
                      }}
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      {RIG_CONSTANTS.pupilOptions.map(([v, lbl]) => (
                        <option key={v} value={v}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant">
                      {expr.ang === 'fr'
                        ? 'Ojo Derecho (anatómico)'
                        : expr.flipX
                          ? 'Ojo Derecho (cercano)'
                          : 'Ojo Derecho (lejano)'}
                    </span>
                    <select
                      value={expr.eyeR}
                      onChange={(e) => onChange({ eyeR: e.target.value as EyeState })}
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      {eyeOptions.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant">
                      {expr.ang === 'fr'
                        ? 'Ojo Izquierdo (anatómico)'
                        : expr.flipX
                          ? 'Ojo Izquierdo (lejano)'
                          : 'Ojo Izquierdo (cercano)'}
                    </span>
                    <select
                      value={expr.eyeL}
                      onChange={(e) => onChange({ eyeL: e.target.value as EyeState })}
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      {eyeOptions.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant">Pupila Der</span>
                    <select
                      value={expr.pupR}
                      onChange={(e) => onChange({ pupR: e.target.value as PupilChoice })}
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      {RIG_CONSTANTS.pupilOptions.map(([v, lbl]) => (
                        <option key={v} value={v}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant">Pupila Izq</span>
                    <select
                      value={expr.pupL}
                      onChange={(e) => onChange({ pupL: e.target.value as PupilChoice })}
                      className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      {RIG_CONSTANTS.pupilOptions.map(([v, lbl]) => (
                        <option key={v} value={v}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <label className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-md-on-surface-variant">Mirada X</span>
                    <span className="font-mono tabular-nums text-md-on-surface">{expr.gx}px</span>
                  </div>
                  <input
                    type="range"
                    min={-14}
                    max={14}
                    step={1}
                    value={expr.gx}
                    onChange={(e) => onChange({ gx: parseFloat(e.target.value) })}
                    className="studio-slider"
                  />
                </label>
                <label className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-md-on-surface-variant">Mirada Y</span>
                    <span className="font-mono tabular-nums text-md-on-surface">{expr.gy}px</span>
                  </div>
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    step={1}
                    value={expr.gy}
                    onChange={(e) => onChange({ gy: parseFloat(e.target.value) })}
                    className="studio-slider"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 text-xs text-md-on-surface cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={expr.clip}
                  onChange={(e) => onChange({ clip: e.target.checked })}
                  className="accent-md-primary"
                />
                Recortar pupilas dentro de la esclerótica
              </label>

              {(() => {
                const targetEye =
                  expr.ang === 'profile'
                    ? expr.eyeL
                    : noteEyeSide === 'R'
                      ? expr.eyeR
                      : expr.eyeL;
                const savedEyeNote = getVariantCustomNote(
                  { ...bundle.rigDefinition, variantAiNotes },
                  'eyeStates',
                  targetEye
                );
                const eyeDesc = describeEyeMorphology(targetEye);
                return (
                  <div className="space-y-1">
                    {expr.ang !== 'profile' && expr.eyeR !== expr.eyeL && (
                      <div className="flex items-center justify-end gap-1 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setNoteEyeSide('R')}
                          className={`px-1.5 py-0.5 rounded cursor-pointer ${
                            noteEyeSide === 'R'
                              ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'text-md-on-surface-variant hover:text-md-on-surface'
                          }`}
                        >
                          Der ({expr.eyeR})
                        </button>
                        <button
                          type="button"
                          onClick={() => setNoteEyeSide('L')}
                          className={`px-1.5 py-0.5 rounded cursor-pointer ${
                            noteEyeSide === 'L'
                              ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'text-md-on-surface-variant hover:text-md-on-surface'
                          }`}
                        >
                          Izq ({expr.eyeL})
                        </button>
                      </div>
                    )}
                    <VariantAiNoteField
                      category="eyeStates"
                      variantId={targetEye}
                      inferredHint={eyeDesc.hint}
                      savedNote={savedEyeNote}
                      onSave={onUpdateVariantAiNote}
                    />
                  </div>
                );
              })()}
            </div>
          )}

          {/* Brows */}
          {browOptions.length > 0 && (
            <div
              className={`${
                mobileExprTab === 'all' || mobileExprTab === 'brows' ? 'block' : 'hidden'
              } lg:block space-y-2.5 pb-3 border-b border-md-outline-variant`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-md-on-surface">
                  Cejas ({browOptions.length})
                </span>
                <div className="flex items-center gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                  {(['center', 'inner'] as const).map((pv) => (
                    <button
                      key={pv}
                      type="button"
                      onClick={() => onChange({ bpivot: pv })}
                      className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
                        expr.bpivot === pv ? 'bg-md-primary text-md-on-primary' : 'text-md-on-surface-variant hover:text-md-on-surface'
                      }`}
                    >
                      {pv === 'center' ? 'Centro' : 'Interno'}
                    </button>
                  ))}
                </div>
              </div>

              {expr.ang === 'profile' ? (
                <select
                  value={expr.browL}
                  onChange={(e) => {
                    const val = e.target.value as BrowState;
                    onChange({ browL: val, browR: val });
                  }}
                  className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                >
                  {browOptions.map((o) => (
                    <option key={o} value={o}>
                      Perfil: {o}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={expr.browR}
                    onChange={(e) => onChange({ browR: e.target.value as BrowState })}
                    className="px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                  >
                    {browOptions.map((o) => (
                      <option key={o} value={o}>
                        {expr.ang === 'fr' ? `Der: ${o}` : expr.flipX ? `Der (Cercana): ${o}` : `Der (Lejana): ${o}`}
                      </option>
                    ))}
                  </select>
                  <select
                    value={expr.browL}
                    onChange={(e) => onChange({ browL: e.target.value as BrowState })}
                    className="px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                  >
                    {browOptions.map((o) => (
                      <option key={o} value={o}>
                        {expr.ang === 'fr' ? `Izq: ${o}` : expr.flipX ? `Izq (Lejana): ${o}` : `Izq (Cercana): ${o}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(() => {
                const isAsymmetric = expr.browRy !== expr.browLy || expr.browRr !== expr.browLr;
                const isProfile = expr.ang === 'profile';
                const effectiveUnlocked = !isProfile && (browsUnlocked || isAsymmetric);

                return (
                  <div className="space-y-2">
                    {!isProfile && (
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="inline-flex items-center gap-1 text-md-on-surface-variant">
                          {effectiveUnlocked ? 'Cejas independientes (4 controles)' : 'Cejas vinculadas (simétricas)'}
                          <InfoTip
                            title="Cejas vinculadas vs separadas"
                            text="Vinculadas mueven ambas cejas simétricamente. Desbloquéalas para levantar una sola ceja (duda, sarcasmo o asimetría expresiva)."
                          />
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (effectiveUnlocked) {
                              setBrowsUnlocked(false);
                              onChange({ browLy: expr.browRy, browLr: expr.browRr });
                            } else {
                              setBrowsUnlocked(true);
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border cursor-pointer transition-colors ${
                            effectiveUnlocked
                              ? 'border-amber-600/40 dark:border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20'
                              : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface'
                          }`}
                          title={
                            effectiveUnlocked
                              ? 'Vincular cejas (igualar izquierda con derecha)'
                              : 'Separar cejas para controlar altura y ángulo por separado'
                          }
                        >
                          {effectiveUnlocked ? (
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
                    )}

                    {effectiveUnlocked ? (
                      <div className="grid grid-cols-2 gap-3">
                        <label className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-md-on-surface-variant">Altura Der</span>
                            <span className="font-mono tabular-nums text-md-on-surface">{expr.browRy}px</span>
                          </div>
                          <input
                            type="range"
                            min={-16}
                            max={16}
                            step={1}
                            value={expr.browRy}
                            onChange={(e) => onChange({ browRy: parseFloat(e.target.value) })}
                            className="studio-slider"
                          />
                        </label>
                        <label className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-md-on-surface-variant">Altura Izq</span>
                            <span className="font-mono tabular-nums text-md-on-surface">{expr.browLy}px</span>
                          </div>
                          <input
                            type="range"
                            min={-16}
                            max={16}
                            step={1}
                            value={expr.browLy}
                            onChange={(e) => onChange({ browLy: parseFloat(e.target.value) })}
                            className="studio-slider"
                          />
                        </label>
                        <label className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-md-on-surface-variant">Ángulo Der</span>
                            <span className="font-mono tabular-nums text-md-on-surface">{expr.browRr}°</span>
                          </div>
                          <input
                            type="range"
                            min={-28}
                            max={28}
                            step={1}
                            value={expr.browRr}
                            onChange={(e) => onChange({ browRr: parseFloat(e.target.value) })}
                            className="studio-slider"
                          />
                        </label>
                        <label className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-md-on-surface-variant">Ángulo Izq</span>
                            <span className="font-mono tabular-nums text-md-on-surface">{expr.browLr}°</span>
                          </div>
                          <input
                            type="range"
                            min={-28}
                            max={28}
                            step={1}
                            value={expr.browLr}
                            onChange={(e) => onChange({ browLr: parseFloat(e.target.value) })}
                            className="studio-slider"
                          />
                        </label>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3">
                        <label className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-md-on-surface-variant">Altura {isProfile ? 'Perfil' : 'Der / Izq'}</span>
                            <span className="font-mono tabular-nums text-md-on-surface">{expr.browRy}px</span>
                          </div>
                          <input
                            type="range"
                            min={-16}
                            max={16}
                            step={1}
                            value={expr.browRy}
                            onChange={(e) => {
                              const v = parseFloat(e.target.value);
                              onChange({ browRy: v, browLy: v });
                            }}
                            className="studio-slider"
                          />
                        </label>
                        <label className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-md-on-surface-variant">Ángulo {isProfile ? 'Perfil' : 'Der / Izq'}</span>
                            <span className="font-mono tabular-nums text-md-on-surface">{expr.browRr}°</span>
                          </div>
                          <input
                            type="range"
                            min={-28}
                            max={28}
                            step={1}
                            value={expr.browRr}
                            onChange={(e) => {
                              const v = parseFloat(e.target.value);
                              onChange({ browRr: v, browLr: v });
                            }}
                            className="studio-slider"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })()}

              {(() => {
                const targetBrow =
                  expr.ang === 'profile'
                    ? expr.browL
                    : noteBrowSide === 'R'
                      ? expr.browR
                      : expr.browL;
                const savedBrowNote = getVariantCustomNote(
                  { ...bundle.rigDefinition, variantAiNotes },
                  'browStates',
                  targetBrow
                );
                const browDesc = describeBrowMorphology(targetBrow);
                return (
                  <div className="space-y-1">
                    {expr.ang !== 'profile' && expr.browR !== expr.browL && (
                      <div className="flex items-center justify-end gap-1 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setNoteBrowSide('R')}
                          className={`px-1.5 py-0.5 rounded cursor-pointer ${
                            noteBrowSide === 'R'
                              ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'text-md-on-surface-variant hover:text-md-on-surface'
                          }`}
                        >
                          Der ({expr.browR})
                        </button>
                        <button
                          type="button"
                          onClick={() => setNoteBrowSide('L')}
                          className={`px-1.5 py-0.5 rounded cursor-pointer ${
                            noteBrowSide === 'L'
                              ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'text-md-on-surface-variant hover:text-md-on-surface'
                          }`}
                        >
                          Izq ({expr.browL})
                        </button>
                      </div>
                    )}
                    <VariantAiNoteField
                      category="browStates"
                      variantId={targetBrow}
                      inferredHint={browDesc.hint}
                      savedNote={savedBrowNote}
                      onSave={onUpdateVariantAiNote}
                    />
                  </div>
                );
              })()}
            </div>
          )}

          {/* Mouth & Tears */}
          {(restOptions.length > 0 || caps.mouthCharts.length > 0 || eyeOptions.length > 0) && (
            <div
              className={`${
                mobileExprTab === 'all' || mobileExprTab === 'mouth' ? 'block' : 'hidden'
              } lg:block space-y-2.5`}
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-md-on-surface">
                <span>Boca y Lágrimas</span>
                <InfoTip
                  title="Resting vs Mouth Chart"
                  text="«Resting» muestra una boca en silencio/reposo según la emoción. Los «Mouth Chart» muestran fonemas (A, E, O, M…) usados para hablar y sincronización labial."
                />
              </div>
              {(restOptions.length > 0 || caps.mouthCharts.length > 0) ? (
                <>
                  <div className="flex flex-wrap gap-1 p-1 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                    {restOptions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onChange({ mouthMode: 'rest' })}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                          expr.mouthMode === 'rest'
                            ? 'bg-md-primary text-md-on-primary'
                            : 'text-md-on-surface-variant hover:text-md-on-surface'
                        }`}
                      >
                        Resting
                      </button>
                    )}
                    {caps.mouthCharts.map((chart) => (
                      <button
                        key={chart}
                        type="button"
                        onClick={() => onChange({ mouthMode: chart })}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                          expr.mouthMode === chart
                            ? 'bg-md-primary text-md-on-primary'
                            : 'text-md-on-surface-variant hover:text-md-on-surface'
                        }`}
                      >
                        {chart}
                      </button>
                    ))}
                  </div>

                  {expr.mouthMode === 'rest' && restOptions.length > 0 ? (
                    <select
                      value={expr.rest}
                      onChange={(e) => onChange({ rest: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                    >
                      {restOptions.map((m) => (
                        <option key={m} value={m}>
                          {formatMouthLabel(m)}
                        </option>
                      ))}
                    </select>
                  ) : letterOptions.length > 0 ? (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 sm:gap-1">
                      {letterOptions.map((l) => (
                        <button
                          key={l}
                          type="button"
                          onClick={() => onChange({ letter: l })}
                          className={`min-h-[40px] sm:min-h-0 py-1.5 text-xs font-mono rounded-lg border cursor-pointer ${
                            expr.letter === l
                              ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                          }`}
                          title={RIG_CONSTANTS.sounds[l] || l}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {(() => {
                    const isRest = expr.mouthMode === 'rest' && restOptions.length > 0;
                    const noteCategory: VariantNoteCategory = isRest ? 'restingMouths' : 'mouthCharts';
                    const targetMouth = isRest ? expr.rest : expr.mouthMode;
                    const savedMouthNote = getVariantCustomNote(
                      { ...bundle.rigDefinition, variantAiNotes },
                      noteCategory,
                      targetMouth
                    );
                    const mouthDesc = describeMouthMorphology(targetMouth);
                    return (
                      <VariantAiNoteField
                        category={noteCategory}
                        variantId={targetMouth}
                        inferredHint={mouthDesc.hint}
                        savedNote={savedMouthNote}
                        onSave={onUpdateVariantAiNote}
                      />
                    );
                  })()}
                </>
              ) : (
                <div className="text-[11px] text-md-on-surface-variant">
                  No hay variantes de boca asignadas a este personaje.
                </div>
              )}

              {eyeOptions.length > 0 && (
                <div className="grid grid-cols-3 gap-1 p-1 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                  {(
                    [
                      ['none', 'Sin lágrimas'],
                      ['small', 'Small-Tears'],
                      ['big', 'Tears'],
                    ] as const
                  ).map(([v, lbl]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => onChange({ tears: v as TearLevel })}
                      className={`py-1 text-[11px] rounded-md cursor-pointer ${
                        expr.tears === v
                          ? 'bg-md-primary text-md-on-primary font-medium'
                          : 'text-md-on-surface-variant hover:text-md-on-surface'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Material 3 Bottom Navigation Bar for Expresiones (< lg) */}
      {!isBackView && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-md-outline-variant bg-md-surface-container/95 backdrop-blur-md pb-safe">
          <div className="flex items-center justify-between gap-1 px-1.5 h-14 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'presets' as const, label: 'Presets', Icon: Sparkles },
                eyeOptions.length > 0 ? { id: 'eyes' as const, label: 'Ojos', Icon: Eye } : null,
                browOptions.length > 0
                  ? { id: 'brows' as const, label: 'Cejas', Icon: SlidersHorizontal }
                  : null,
                restOptions.length > 0 || caps.mouthCharts.length > 0 || eyeOptions.length > 0
                  ? { id: 'mouth' as const, label: 'Boca', Icon: Smile }
                  : null,
                caps.reactions.length > 0
                  ? { id: 'reactions' as const, label: 'Reacc.', Icon: Heart }
                  : null,
                { id: 'all' as const, label: 'Todo', Icon: Layers },
              ].filter(Boolean) as Array<{
                id: typeof mobileExprTab;
                label: string;
                Icon: React.ComponentType<{ className?: string }>;
              }>
            ).map(({ id, label, Icon }) => {
              const active = mobileExprTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMobileExprTab(id)}
                  className={`min-w-[50px] min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[10px] transition-colors cursor-pointer shrink-0 ${
                    active ? 'text-md-on-surface font-semibold' : 'text-md-on-surface-variant'
                  }`}
                >
                  <span
                    className={`px-3 py-0.5 rounded-full transition-colors ${
                      active
                        ? 'bg-md-secondary-container text-md-on-secondary-container'
                        : 'bg-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
