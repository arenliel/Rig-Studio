import {
  BookmarkPlus,
  ChevronDown,
  ExternalLink,
  Lock,
  Unlock,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  BODY_POSE_CATEGORY_LABEL,
  bodyPoseToExpressionPatch,
  describeArmRuleShort,
  filterArmPosesForView,
  formatArmPoseLabelClean,
  getArmPerspectiveRole,
  hasOwnBehindArmAsset,
  inferArmBasePass,
  isSplitArmPose,
  resolveArmEffectiveRule,
  resolveBodyPoseForView,
  resolveBodyPosesForRig,
  resolveSplitArmPoseId,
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
  TearLevel,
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

export function ExpressionControls({
  bundle,
  expr,
  mode,
  expressionLibrary,
  onChange,
  onApplyPreset,
  onSaveToLibrary,
  onSaveBodyPose,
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
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [bodyPosesOpen, setBodyPosesOpen] = useState(false);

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

  const formatArmOptionCleanLabel = (a: (typeof caps.armPosesRight)[number]) =>
    formatArmPoseLabelClean(a);

  const formatArmOptionLabel = (a: (typeof caps.armPosesRight)[number]) =>
    `${a.pass === 'Behind' ? 'Detrás (Under)' : 'Delante (Over)'} · ${formatArmOptionCleanLabel(a)}`;

  const rightArmList = filterArmPosesForView(caps, 'Right', expr.ang);
  const leftArmList = filterArmPosesForView(caps, 'Left', expr.ang);

  const renderArmOptions = (
    list: typeof caps.armPosesRight,
    passFilter: 'Behind' | 'Front' | null
  ) => {
    if (list.length === 0) {
      return (
        <option value="" disabled>
          {passFilter === 'Behind'
            ? 'Sin poses debajo del torso en esta vista'
            : 'Sin poses disponibles en esta vista'}
        </option>
      );
    }
    if (passFilter) {
      return list.map((a) => (
        <option key={a.id} value={a.id}>
          {formatArmOptionCleanLabel(a)}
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
                {formatArmOptionCleanLabel(a)}
              </option>
            ))}
          </optgroup>
        )}
        {overList.length > 0 && (
          <optgroup label="Delante del torso (Over · Apoyo)">
            {overList.map((a) => (
              <option key={a.id} value={a.id}>
                {formatArmOptionCleanLabel(a)}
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
    const passR = inferArmBasePass(expr.armR, armInfoR?.pass);
    const passL = inferArmBasePass(expr.armL, armInfoL?.pass);
    const ruleR = resolveArmEffectiveRule(
      bundle.rigDefinition,
      expr.ang,
      expr.armR,
      armInfoR?.forearmPath,
      passR,
      isBackView,
      hasOwnBehindArmAsset(bundle, expr.ang, passR, armInfoR?.layerPaths),
      armInfoR?.upperArmPath,
      'Right',
      armInfoR?.label
    );
    const ruleL = resolveArmEffectiveRule(
      bundle.rigDefinition,
      expr.ang,
      expr.armL,
      armInfoL?.forearmPath,
      passL,
      isBackView,
      hasOwnBehindArmAsset(bundle, expr.ang, passL, armInfoL?.layerPaths),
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

    const hasHeadOrBodyTurn =
      Math.abs(expr.yaw) > 0.005 ||
      Math.abs(expr.pitch) > 0.005 ||
      Math.abs(expr.bodyTurn) > 0.005 ||
      Math.abs(expr.bodyPitch ?? 0) > 0.005 ||
      Math.abs(expr.headRoll ?? 0) > 0.005 ||
      Math.abs(expr.bodyRoll ?? 0) > 0.005;
    const headMaxDeg = expr.ang === 'profile' ? 20 : 22;
    const bodyMaxDeg = expr.ang === 'profile' ? 11 : 14;
    const fmtUnit = (v: number) => (v >= 0 ? `+${v.toFixed(2)}` : v.toFixed(2));

    return (
      <div className="space-y-4 pb-4 lg:pb-0">
        {/* Compact Collapsible Base Body Poses (closed by default so sliders lead) */}
        {showArmsSection && (
          <div className="pb-2.5 border-b border-md-outline-variant space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setBodyPosesOpen((v) => !v)}
                aria-expanded={bodyPosesOpen}
                className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-xs text-md-on-surface cursor-pointer transition-colors"
              >
                <span className="truncate">
                  <span className="text-md-on-surface-variant">Poses base:</span>{' '}
                  <span className="font-medium">{activeBodyPose?.name || 'Personalizada'}</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-md-on-surface-variant shrink-0 transition-transform ${
                    bodyPosesOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {onSaveBodyPose && !hideLibrarySaver && activeBodyPose && (
                <button
                  type="button"
                  onClick={handleUpdateActiveBodyPoseForView}
                  title={`Guardar cambios en «${activeBodyPose.name}» (${HEAD_ANGLE_LABELS[expr.ang]})`}
                  className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer whitespace-nowrap shrink-0"
                >
                  Guardar
                </button>
              )}
            </div>

            {bodyPoseSavedMsg && (
              <div className="text-[11px] text-emerald-800 dark:text-emerald-200 bg-emerald-500/12 border border-emerald-600/35 dark:border-emerald-500/35 rounded-lg px-2 py-1">
                {bodyPoseSavedMsg}
              </div>
            )}

            {bodyPosesOpen && (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-md-on-surface-variant">
                    Vista {HEAD_ANGLE_LABELS[expr.ang]} · Elige o crea una postura
                  </span>
                  {onSaveBodyPose && !hideLibrarySaver && (
                    <button
                      type="button"
                      onClick={() => setShowBodyPoseSaver((v) => !v)}
                      className="text-md-primary hover:underline cursor-pointer whitespace-nowrap font-medium"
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
          </div>
        )}

        {/* Arms & Legs (Pose & Elbow Sliders First) */}
        {(showArmsSection || showLegsOption) && (
          <div className="space-y-3 pb-3 border-b border-md-outline-variant">
            <div className="text-xs font-medium text-md-on-surface">Brazos y Piernas</div>

            <div className="space-y-2.5">
              {orderedArmBlocks.map((arm) => {
                const showThisArm =
                  arm.list.length > 0 || bundle.rigDefinition.rigMode === 'aren_legacy';
                if (!showThisArm) return null;
                const isRight = arm.side === 'Right';
                return (
                  <div key={arm.side} className="space-y-2">
                    <label className="block space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-md-on-surface font-medium truncate">
                          {arm.role.label}
                        </span>
                        <span className="text-[10px] text-md-on-surface-variant font-mono truncate">
                          {describeArmRuleShort(arm.rule)}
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
                                arm.role.passFilter || 'Front',
                                expr.ang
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
                          Mano {isRight ? 'Derecha' : 'Izquierda'}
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
                          className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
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

        {/* Head & Body Acting Sliders */}
        <div className="space-y-3 pb-3 border-b border-md-outline-variant">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-md-on-surface">Cabeza, Giro y Torso</span>
            {hasHeadOrBodyTurn && (
              <button
                type="button"
                onClick={() =>
                  onChange({
                    yaw: 0,
                    pitch: 0,
                    bodyTurn: 0,
                    bodyPitch: 0,
                    headRoll: 0,
                    bodyRoll: 0,
                  })
                }
                className="text-[11px] text-md-primary hover:underline cursor-pointer"
              >
                Centrar a 0
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-md-on-surface-variant">Giro cabeza</span>
                <span className="font-mono tabular-nums text-md-on-surface">{fmtUnit(expr.yaw)}</span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={expr.yaw}
                onChange={(e) => onChange({ yaw: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-md-on-surface-variant">Pitch cabeza</span>
                <span className="font-mono tabular-nums text-md-on-surface">{fmtUnit(expr.pitch)}</span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={expr.pitch}
                onChange={(e) => onChange({ pitch: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-md-on-surface-variant">Giro cuerpo</span>
                <span className="font-mono tabular-nums text-md-on-surface">{fmtUnit(expr.bodyTurn)}</span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={expr.bodyTurn}
                onChange={(e) => onChange({ bodyTurn: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-md-on-surface-variant">Inclinación</span>
                <span className="font-mono tabular-nums text-md-on-surface">
                  {fmtUnit(expr.bodyPitch ?? 0)}
                </span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={expr.bodyPitch ?? 0}
                onChange={(e) => onChange({ bodyPitch: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-md-on-surface-variant">Ladeo cabeza</span>
                <span className="font-mono tabular-nums text-md-on-surface">
                  {Math.round((expr.headRoll ?? 0) * headMaxDeg)}°
                </span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={expr.headRoll ?? 0}
                onChange={(e) => onChange({ headRoll: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-md-on-surface-variant">Ladeo torso</span>
                <span className="font-mono tabular-nums text-md-on-surface">
                  {Math.round((expr.bodyRoll ?? 0) * bodyMaxDeg)}°
                </span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={expr.bodyRoll ?? 0}
                onChange={(e) => onChange({ bodyRoll: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-md-on-surface-variant">Cuello</span>
                <span className="font-mono tabular-nums text-md-on-surface">{expr.neck.toFixed(2)}</span>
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
            <label className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-md-on-surface-variant">Rebote (Dy)</span>
                <span className="font-mono tabular-nums text-md-on-surface">{expr.bodyDy}px</span>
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
          </div>
        </div>

        {/* Secondary Motion (Hair / Cloak) */}
        {showHairInertia && (
          <div className="space-y-3 pb-3 border-b border-md-outline-variant">
            <div className="text-xs font-medium text-md-on-surface">Inercia Secundaria</div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-md-on-surface-variant">Pelo X</span>
                  <span className="font-mono tabular-nums text-md-on-surface">{expr.hairX.toFixed(2)}</span>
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

              <label className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-md-on-surface-variant">Pelo Y</span>
                  <span className="font-mono tabular-nums text-md-on-surface">{expr.hairY.toFixed(2)}</span>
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
                <>
                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-md-on-surface-variant">Capa X</span>
                      <span className="font-mono tabular-nums text-md-on-surface">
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
                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-md-on-surface-variant">Capa Y</span>
                      <span className="font-mono tabular-nums text-md-on-surface">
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
                </>
              )}
            </div>
          </div>
        )}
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
    <div className="space-y-4 pb-4 lg:pb-0">
      {/* Compact Collapsible Variants Bar (closed by default so sliders lead) */}
      <div className="space-y-2 pb-2.5 border-b border-md-outline-variant">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPresetsOpen((v) => !v)}
            aria-expanded={presetsOpen}
            className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-xs text-md-on-surface cursor-pointer transition-colors"
          >
            <span className="truncate font-medium">
              Variantes ({expressionLibrary.length})
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-md-on-surface-variant shrink-0 transition-transform ${
                presetsOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRandomize}
              className="px-2 py-1.5 text-[11px] rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-primary cursor-pointer"
            >
              Aleatorio
            </button>
            <button
              type="button"
              onClick={onResetExpression}
              className="px-2 py-1.5 text-[11px] rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
            >
              Neutro
            </button>
          </div>
        </div>

        {savedNotice && (
          <div className="px-2.5 py-1.5 rounded-lg border border-emerald-600/35 dark:border-emerald-500/40 bg-emerald-500/12 text-[11px] text-emerald-800 dark:text-emerald-200">
            {savedNotice}
          </div>
        )}

        {presetsOpen && (
          <div className="space-y-2.5 pt-1">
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
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={onOpenShowcase}
                    title="Ver todas las variantes en Taller y Ficha"
                    className="p-1 rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface cursor-pointer shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>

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
        )}
      </div>

      {/* View-specific note when Back views omit facial anatomy */}
      {isBackView ? (
        <div className="p-3 rounded-lg border border-md-outline-variant bg-md-surface-lowest text-xs text-md-on-surface-variant leading-relaxed">
          Vista trasera ({expr.ang === 'back0' ? 'Espalda 0' : 'Espalda 3/4'}): ojos, cejas, nariz y boca están desactivados por regla anatómica. Cambia a Frontal, 3/4 o Perfil para editar expresiones faciales.
        </div>
      ) : (
        <>
          {/* Eyes & Gaze Sliders */}
          {eyeOptions.length > 0 && (
            <div className="space-y-2.5 pb-3 border-b border-md-outline-variant">
              <div className="flex items-center justify-between text-xs font-medium text-md-on-surface">
                <span>Ojos y Mirada</span>
                <span className="text-[10px] font-normal text-md-on-surface-variant">
                  {expr.ang === 'fr'
                    ? 'Frontal'
                    : expr.ang === 'profile'
                      ? 'Perfil'
                      : expr.flipX
                        ? '3/4 Inv.'
                        : '3/4'}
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
                        ? 'Ojo Derecho'
                        : expr.flipX
                          ? 'Ojo Der (cercano)'
                          : 'Ojo Der (lejano)'}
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
                        ? 'Ojo Izquierdo'
                        : expr.flipX
                          ? 'Ojo Izq (lejano)'
                          : 'Ojo Izq (cercano)'}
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
            </div>
          )}

          {/* Brows */}
          {browOptions.length > 0 && (() => {
            const isAsymmetric = expr.browRy !== expr.browLy || expr.browRr !== expr.browLr;
            const isProfile = expr.ang === 'profile';
            const effectiveUnlocked = !isProfile && (browsUnlocked || isAsymmetric);

            return (
              <div className="space-y-2.5 pb-3 border-b border-md-outline-variant">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-md-on-surface">
                    Cejas
                  </span>
                  {!isProfile && (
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
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border cursor-pointer transition-colors ${
                        effectiveUnlocked
                          ? 'border-amber-600/40 dark:border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20'
                          : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface'
                      }`}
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
                  )}
                </div>

                {isProfile ? (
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

          {/* Mouth & Tears */}
          {(restOptions.length > 0 || caps.mouthCharts.length > 0 || eyeOptions.length > 0) && (
            <div className="space-y-2.5 pb-3 border-b border-md-outline-variant">
              <div className="text-xs font-medium text-md-on-surface">Boca y Lágrimas</div>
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

          {/* Optional Anime Reactions (only shown if PSD contains Reactions/*) */}
          {caps.reactions.length > 0 && (
            <div className="space-y-2 pb-3 border-b border-md-outline-variant">
              <div className="text-xs font-medium text-md-on-surface">Reacciones</div>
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
        </>
      )}
    </div>
  );
}
