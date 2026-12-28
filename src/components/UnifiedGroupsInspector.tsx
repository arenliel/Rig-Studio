import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Copy,
  Info,
  Lock,
  RotateCcw,
  Shirt,
  SlidersHorizontal,
  Smile,
  Unlock,
} from 'lucide-react';
import {
  getBodyPitchKeys,
  getBodyPoseKeys,
  getSlotMeta,
  HEAD_ANGLE_LABELS,
  resolveEffectiveBrowPivot,
  resolveEffectiveClipPupils,
  resolveEffectiveShadowFollow,
  resolveEffectiveTorsoShadowOffsetX,
} from '../rig/defaultProfiles';
import { ArmPoseCalibrationPanel } from './ArmPoseCalibrationPanel';

const round2 = (n: number) => Math.round(n * 100) / 100;
import {
  buildGroupSliderComparison,
  buildSlotSliderComparison,
  formatComparisonDelta,
  formatComparisonValue,
  formatShortViewLabel,
  type SliderComparisonConfig,
} from '../rig/referenceComparison';
import { RefGhostTick, RefMobileChip, useReferenceCompare } from './ReferenceCompareContext';
import {
  computeDynamicNeckSafeRange,
  computeGroupSummary,
  getVisibleControlsForAxis,
  readSlotTransformFromProfile,
  resolveStudioGroups,
  type DynamicNeckSafeRange,
  type GroupAxisDeltaInput,
  type StudioGroupDescriptor,
} from '../rig/studioGroups';
import type {
  ArmRigConfig,
  CervicalBodyPitchAdjust,
  CervicalBodyYawAdjust,
  ExpressionState,
  FacialRigRules,
  HeadAngle,
  KeyExtreme,
  LayerKeyTransform,
  RigAssetBundle,
  RigCapabilities,
  RigDefinition,
  RigPoseProfile,
  RigSlotId,
  ShadowRigRules,
  StudioAxis,
  StudioGroupId,
} from '../types/rig';

function getGroupIcon(id: StudioGroupId) {
  switch (id) {
    case 'headFace':
      return <Smile className="w-4 h-4" />;
    case 'neckCollar':
      return <ArrowUpDown className="w-4 h-4" />;
    case 'bodyLegs':
      return <Shirt className="w-4 h-4" />;
    case 'arms':
      return <Activity className="w-4 h-4" />;
    default:
      return <SlidersHorizontal className="w-4 h-4" />;
  }
}

interface GroupSliderProps {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  displayValue?: string;
  onChange: (nextVal: number) => void;
  comparison?: SliderComparisonConfig;
}

function GroupSlider({
  label,
  hint,
  value,
  min,
  max,
  step,
  unit,
  displayValue,
  onChange,
  comparison,
}: GroupSliderProps) {
  const { compareEnabled, activeComparison, reportComparison, scheduleClearComparison } =
    useReferenceCompare();
  const clamped = Math.max(min, Math.min(max, value));
  const isActive = Boolean(comparison && activeComparison?.id === comparison.id);
  const showCompare = Boolean(compareEnabled && comparison);

  const emitComparison = (keepOpen: boolean) => {
    if (!comparison || !compareEnabled) return;
    reportComparison(
      {
        id: comparison.id,
        label: comparison.label,
        extremeLabel: comparison.extremeLabel,
        unit: comparison.unit,
        decimals: comparison.decimals,
        currentDisplayVal: comparison.currentDisplayVal,
        refAng: comparison.refAng,
        comparable: comparison.comparable,
        refDisplayVal: comparison.refDisplayVal,
        refTickFraction: comparison.refTickFraction,
        note: comparison.note,
        onMatch: comparison.onMatch,
      },
      keepOpen
    );
  };

  const refFormatted =
    comparison && comparison.comparable && comparison.refDisplayVal !== null
      ? formatComparisonValue(comparison.refDisplayVal, comparison.unit, comparison.decimals)
      : '';
  const deltaFormatted =
    comparison && comparison.comparable && comparison.refDisplayVal !== null
      ? formatComparisonDelta(
          comparison.currentDisplayVal,
          comparison.refDisplayVal,
          comparison.unit,
          comparison.decimals
        )
      : '';
  const isMatched = deltaFormatted === 'Igual';

  return (
    <div className="space-y-1.5">
      <div className="flex items-start lg:items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          <span className="text-md-on-surface-variant leading-snug lg:truncate block">{label}</span>
          {hint && (
            <span className="text-[10px] text-md-on-surface-variant/80 block leading-tight mt-0.5">
              {hint}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="px-1.5 py-0.5 text-right font-mono tabular-nums text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface min-w-[54px]">
            {displayValue !== undefined ? displayValue : value.toFixed(step >= 1 ? 0 : 1)}
          </span>
          <span className="text-[11px] text-md-on-surface-variant font-mono w-5">{unit}</span>
        </div>
      </div>

      {showCompare && isActive && comparison && (
        <RefMobileChip
          refShortLabel={formatShortViewLabel(comparison.refAng)}
          comparable={comparison.comparable}
          refFormatted={refFormatted}
          deltaFormatted={deltaFormatted}
          note={comparison.note}
          onMatch={comparison.onMatch}
          isMatched={isMatched}
        />
      )}

      <div className="relative flex items-center">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={clamped}
          onPointerDown={() => emitComparison(true)}
          onFocus={() => emitComparison(true)}
          onPointerUp={() => comparison && scheduleClearComparison(comparison.id)}
          onPointerCancel={() => comparison && scheduleClearComparison(comparison.id)}
          onBlur={() => comparison && scheduleClearComparison(comparison.id)}
          onChange={(e) => {
            const nextVal = parseFloat(e.target.value);
            emitComparison(true);
            onChange(nextVal);
          }}
          className="studio-slider"
        />
        {showCompare && comparison && comparison.comparable && (
          <RefGhostTick
            fraction={comparison.refTickFraction}
            active={isActive}
            title={`${HEAD_ANGLE_LABELS[comparison.refAng]}: ${refFormatted}`}
          />
        )}
      </div>
    </div>
  );
}

export interface UnifiedGroupsInspectorProps {
  ang: HeadAngle;
  studioAxis: StudioAxis;
  extreme: KeyExtreme;
  profile: RigPoseProfile;
  capabilities?: RigCapabilities;
  rigDefinition?: RigDefinition;
  bundle?: RigAssetBundle;
  expr?: ExpressionState;
  activeGroupId?: StudioGroupId;
  studioLockRestingArms?: boolean;
  onToggleStudioLockRestingArms?: () => void;
  onApplyGroupDelta: (group: StudioGroupDescriptor, delta: GroupAxisDeltaInput) => void;
  onMirrorGroup: (group: StudioGroupDescriptor, fromExtreme: KeyExtreme) => void;
  onResetGroup: (group: StudioGroupDescriptor) => void;
  onUpdateNeckHeadTransform: (patch: { dx?: number; dy?: number; scaleX?: number; scaleY?: number }) => void;
  onUpdateBodyYawNeck?: (extreme: 'minus1' | 'plus1', patch: Partial<CervicalBodyYawAdjust>) => void;
  onUpdateBodyPitchCervical?: (extreme: 'minus1' | 'plus1', patch: Partial<CervicalBodyPitchAdjust>) => void;
  onUpdateBodyPitchForearmOverlap?: (
    extreme: 'minus1' | 'plus1',
    side: 'right' | 'left' | 'both',
    overlapPx: number
  ) => void;
  onUpdateArmConfig?: (armRigConfig: ArmRigConfig) => void;
  onUpdateFacialRigRules?: (patch: Partial<FacialRigRules>) => void;
  onUpdateShadowRigRules?: (patch: Partial<ShadowRigRules>) => void;
  pickingElbowPivot?: boolean;
  pickingElbowSide?: 'Right' | 'Left' | null;
  onStartPickingElbowPivot?: (side: 'Right' | 'Left') => void;
  onOpenAddArmCombo?: (ctx: {
    side: 'Right' | 'Left';
    pass: 'Front' | 'Behind';
    upperArmPath: string;
    upperAngleLabel: string;
  }) => void;
  onChangeExpr?: (patch: Partial<ExpressionState>) => void;
  onEnterPieceMode: (slot: RigSlotId) => void;
  onExtremeChange: (extreme: KeyExtreme) => void;
}

export function UnifiedGroupsInspector({
  ang,
  studioAxis,
  extreme,
  profile,
  capabilities,
  rigDefinition,
  bundle,
  expr,
  activeGroupId,
  studioLockRestingArms = true,
  onToggleStudioLockRestingArms,
  onApplyGroupDelta,
  onMirrorGroup,
  onResetGroup,
  onUpdateNeckHeadTransform,
  onUpdateBodyYawNeck,
  onUpdateBodyPitchCervical,
  onUpdateBodyPitchForearmOverlap,
  onUpdateArmConfig,
  onUpdateFacialRigRules,
  onUpdateShadowRigRules,
  pickingElbowPivot = false,
  pickingElbowSide = null,
  onStartPickingElbowPivot,
  onOpenAddArmCombo,
  onChangeExpr,
  onEnterPieceMode,
  onExtremeChange,
}: UnifiedGroupsInspectorProps) {
  const { compareEnabled, referenceAng } = useReferenceCompare();
  const groups = resolveStudioGroups(capabilities, ang);
  const filter = getVisibleControlsForAxis(studioAxis, extreme);
  const customSlots = capabilities?.customSlots || [];
  const [armsCalibSide, setArmsCalibSide] = useState<'Right' | 'Left'>('Right');
  const handleArmsCalibSideChange = (nextSide: 'Right' | 'Left') => {
    setArmsCalibSide(nextSide);
    if (pickingElbowPivot && pickingElbowSide && pickingElbowSide !== nextSide) {
      onStartPickingElbowPivot?.(nextSide);
    }
  };

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false
  );
  const [mobileGroupId, setMobileGroupId] = useState<StudioGroupId>(
    () => activeGroupId ?? groups[0]?.id ?? 'headFace'
  );
  const [openPiecesDrawer, setOpenPiecesDrawer] = useState<Record<StudioGroupId, boolean>>({
    headFace: false,
    neckCollar: false,
    bodyLegs: false,
    arms: false,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = (ev: MediaQueryListEvent) => setIsMobileViewport(ev.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (activeGroupId && groups.some((g) => g.id === activeGroupId)) {
      setMobileGroupId(activeGroupId);
    }
  }, [activeGroupId, groups]);

  const resolvedMobileGroupId = groups.some((g) => g.id === mobileGroupId)
    ? mobileGroupId
    : (groups[0]?.id ?? 'headFace');

  const SHORT_GROUP_LABELS: Record<StudioGroupId, string> = {
    headFace: 'Cabeza',
    neckCollar: 'Cuello',
    bodyLegs: 'Cuerpo',
    arms: 'Brazos',
  };

  const [expandedGroups, setExpandedGroups] = useState<Record<StudioGroupId, boolean>>({
    headFace: true,
    neckCollar: true,
    bodyLegs: true,
    arms: true,
  });

  const toggleGroup = (id: StudioGroupId) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const togglePieces = (id: StudioGroupId) => {
    setOpenPiecesDrawer((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Dynamic geometric neck safe range computed live
  const neckSafeRange: DynamicNeckSafeRange = computeDynamicNeckSafeRange(bundle, ang);

  const armRestingRuleLabel =
    ang === 'fr' || ang === 'back0'
      ? 'Frontal: Ambos brazos detrás · Resting Down'
      : ang === 'q3'
        ? '3/4: Brazo cercano sobre torso · Lejano detrás · Resting Down'
        : ang === 'back34'
          ? '3/4 Trasera: Brazo lejano sobre torso · Cercano detrás · Resting Down'
          : 'Perfil: Brazo en reposo lateral · Resting Down';

  // =========================================================================
  // POSE 0 VIEW (Structural setup, pivots, arm calibration, rules)
  // =========================================================================
  if (extreme === 'zero') {
    return (
      <div className="space-y-3 pb-20 lg:pb-0">
        <div className="p-3 rounded-xl bg-md-surface-lowest border border-emerald-600/35 dark:border-emerald-500/25 space-y-2.5">
          <p className="text-xs text-md-on-surface font-medium">
            Pose neutra de referencia (0) en {HEAD_ANGLE_LABELS[ang]}
          </p>
          <p className="text-[11px] text-md-on-surface-variant leading-relaxed">
            La calibración de giros y movimientos se realiza en los extremos{' '}
            <span className="font-mono text-md-on-surface font-semibold">−1</span> y{' '}
            <span className="font-mono text-md-on-surface font-semibold">+1</span> en{' '}
            {studioAxis === 'yaw' ? 'Yaw (horizontal)' : 'Pitch (vertical)'}. En Pose 0 configuras las
            reglas anatómicas base y los pivotes de los brazos.
          </p>
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => onExtremeChange('minus1')}
              className="min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border border-amber-600/40 dark:border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-100 cursor-pointer font-mono tabular-nums"
            >
              Ir a Pose −1
            </button>
            <button
              type="button"
              onClick={() => onExtremeChange('plus1')}
              className="min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border border-md-primary/40 bg-md-secondary-container hover:brightness-105 text-md-on-secondary-container cursor-pointer font-mono tabular-nums"
            >
              Ir a Pose +1
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {groups.map((g) => (
            <div
              key={g.id}
              className={`${
                isMobileViewport && resolvedMobileGroupId !== g.id ? 'hidden' : 'block'
              } p-3 rounded-xl bg-md-surface-lowest border border-md-outline-variant space-y-3`}
            >
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-md-outline-variant/60">
                <div className="flex items-center gap-2">
                  <span className="text-md-primary">{getGroupIcon(g.id)}</span>
                  <span className="text-xs font-semibold text-md-on-surface">{g.label}</span>
                </div>
                <span className="text-[10px] font-mono text-md-on-surface-variant">{g.slots.length} piezas</span>
              </div>

              {/* Head & Face Pose 0 rules */}
              {g.id === 'headFace' && onUpdateFacialRigRules && (
                <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2">
                  <span className="text-[11px] font-semibold text-md-on-surface block">
                    Reglas del rostro (todo el rig)
                  </span>
                  <div className="space-y-1">
                    <span className="text-[10px] text-md-on-surface-variant block">
                      Pivote de inclinación de cejas
                    </span>
                    <div className="grid grid-cols-2 gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                      {(
                        [
                          ['center', 'Centro'],
                          ['inner', 'Interno (hacia nariz)'],
                        ] as const
                      ).map(([pv, lbl]) => {
                        const activePivot = resolveEffectiveBrowPivot(rigDefinition, expr);
                        return (
                          <button
                            key={pv}
                            type="button"
                            onClick={() => onUpdateFacialRigRules({ browPivot: pv })}
                            className={`min-h-[34px] lg:min-h-[28px] px-2 py-1 text-[10px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                              activePivot === pv
                                ? 'bg-md-primary text-md-on-primary'
                                : 'text-md-on-surface-variant hover:text-md-on-surface'
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-md-on-surface cursor-pointer select-none pt-0.5">
                    <input
                      type="checkbox"
                      checked={resolveEffectiveClipPupils(rigDefinition, expr)}
                      onChange={(e) => onUpdateFacialRigRules({ clipPupils: e.target.checked })}
                      className="accent-md-primary w-3.5 h-3.5"
                    />
                    <span>Recortar pupilas con base del ojo (Clip pupils)</span>
                  </label>
                </div>
              )}

              {/* Neck & Collar Pose 0 rules */}
              {g.id === 'neckCollar' && onUpdateShadowRigRules && (
                <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2">
                  <span className="text-[11px] font-semibold text-md-on-surface block">
                    Reglas de sombra de cuello
                  </span>
                  <label className="flex items-center gap-2 text-[11px] text-md-on-surface cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={resolveEffectiveShadowFollow(rigDefinition, expr)}
                      onChange={(e) =>
                        onUpdateShadowRigRules({ neckShadowFollowHead: e.target.checked })
                      }
                      className="accent-md-primary w-3.5 h-3.5"
                    />
                    <span>Sombra del cuello sigue a la cabeza</span>
                  </label>
                </div>
              )}

              {/* Body & Legs Pose 0 rules */}
              {g.id === 'bodyLegs' && onUpdateShadowRigRules && (
                <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2">
                  <span className="text-[11px] font-semibold text-md-on-surface block">
                    Reglas de sombra de torso
                  </span>
                  {(() => {
                    const effTsh = resolveEffectiveTorsoShadowOffsetX(rigDefinition, expr);
                    return (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-md-on-surface-variant">Offset horizontal sombra torso</span>
                          <span className="font-mono tabular-nums text-md-on-surface">{effTsh ?? 0} px</span>
                        </div>
                        <input
                          type="range"
                          min={-50}
                          max={50}
                          step={1}
                          value={effTsh ?? 0}
                          onChange={(e) =>
                            onUpdateShadowRigRules({ torsoShadowOffsetX: parseFloat(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Arms Pose 0 calibration panel */}
              {g.id === 'arms' && onUpdateArmConfig && (
                <ArmPoseCalibrationPanel
                  ang={ang}
                  side={armsCalibSide}
                  onSideChange={handleArmsCalibSideChange}
                  capabilities={capabilities}
                  rigDefinition={rigDefinition}
                  bundle={bundle}
                  expr={expr}
                  onChangeExpr={onChangeExpr}
                  onUpdateArmConfig={onUpdateArmConfig}
                  variant="groups"
                  pickingElbowPivot={pickingElbowPivot}
                  pickingElbowSide={pickingElbowSide}
                  onStartPickingElbowPivot={onStartPickingElbowPivot}
                  onOpenAddArmCombo={onOpenAddArmCombo}
                />
              )}

              {/* Chips to jump to individual piece mode */}
              <div className="pt-1">
                <span className="text-[10px] text-md-on-surface-variant block mb-1">
                  Editar pieza individual:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {g.slots.map((slotId) => {
                    const lbl = getSlotMeta(slotId, customSlots, ang).label.split(' (')[0];
                    return (
                      <button
                        key={slotId}
                        type="button"
                        onClick={() => onEnterPieceMode(slotId)}
                        className="min-h-[32px] px-2 py-1 text-[11px] rounded-lg border border-md-outline-variant bg-md-surface-container hover:border-md-primary/50 hover:text-md-primary text-md-on-surface cursor-pointer transition-colors"
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Material 3 Bottom Navigation Bar in Pose 0 (< lg) */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-md-outline-variant bg-md-surface-container/95 backdrop-blur-md pb-safe">
          <div className="flex items-center justify-between gap-1 px-1.5 h-14 overflow-x-auto no-scrollbar">
            {groups.map((g) => {
              const selected = resolvedMobileGroupId === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setMobileGroupId(g.id)}
                  className={`min-w-[50px] min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[10px] transition-colors cursor-pointer shrink-0 ${
                    selected ? 'text-md-on-surface font-semibold' : 'text-md-on-surface-variant'
                  }`}
                >
                  <span
                    className={`px-3 py-0.5 rounded-full transition-colors ${
                      selected
                        ? 'bg-md-secondary-container text-md-on-secondary-container'
                        : 'bg-transparent'
                    }`}
                  >
                    {getGroupIcon(g.id)}
                  </span>
                  <span className="truncate">{SHORT_GROUP_LABELS[g.id] ?? g.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // EXTREMES VIEW (-1 / +1)
  // =========================================================================
  const extremeTag = extreme === 'plus1' ? '+1' : '−1';
  const oppExtreme: KeyExtreme = extreme === 'plus1' ? 'minus1' : 'plus1';
  const canMirror = studioAxis === 'yaw' && ang === 'fr';

  return (
    <div className="space-y-3 pb-20 lg:pb-0">
      <div className="hidden lg:flex items-center justify-between gap-2 px-0.5 text-[11px] text-md-on-surface-variant">
        <span>
          {studioAxis === 'yaw'
            ? `Edición de Extremo Horizontal (${extremeTag})`
            : `Edición de Extremo Vertical (${extremeTag})`}
        </span>
        <span className="text-[10px] text-md-on-surface-variant/80">
          Los cambios se guardan automáticamente
        </span>
      </div>

      {groups.map((group) => {
        const isMobileSelected = resolvedMobileGroupId === group.id;
        const isOpen = isMobileViewport
          ? isMobileSelected
          : (expandedGroups[group.id] ?? true);
        const summary = computeGroupSummary(group, profile, ang, studioAxis, extreme, capabilities);

        // Read specific sub-block values cleanly
        // 1. Head & Face
        const headBaseT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'headBase', capabilities);
        const frontHairT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'frontHair', capabilities);
        const backHairT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'backHair', capabilities);
        const hairParallax = round2(
          studioAxis === 'yaw' ? frontHairT.dx - backHairT.dx : frontHairT.dy - backHairT.dy
        );

        const faceT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'faceGroup', capabilities);
        const farEyeT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'farEye', capabilities);
        const faceParallax = round2(
          studioAxis === 'yaw' ? faceT.dx - farEyeT.dx : faceT.dy - farEyeT.dy
        );
        const shForeheadT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'foreheadShadow', capabilities);

        // 2. Neck & Collar
        const neckT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'neck', capabilities);
        const frontCollarT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'neckBody', capabilities);
        const backCollarT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'shirtBack', capabilities);
        const collarParallax = round2(
          studioAxis === 'yaw' ? frontCollarT.dx - backCollarT.dx : frontCollarT.dy - backCollarT.dy
        );
        const shNeckT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'neckShadow', capabilities);
        const bodyYawNeck =
          studioAxis === 'yaw'
            ? getBodyPoseKeys(profile, ang).bodyNeckAdjust?.[extreme] || {}
            : null;
        const bodyPitchCerv =
          studioAxis === 'pitch'
            ? getBodyPitchKeys(profile, ang).cervicalAdjust?.[extreme] || {}
            : null;

        // 3. Body & Legs
        const torsoT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'torso', capabilities);
        const cloakT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'cloak', capabilities);
        const cloakParallax = round2(
          studioAxis === 'yaw' ? torsoT.dx - cloakT.dx : torsoT.dy - cloakT.dy
        );
        const legsT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'legs', capabilities);
        const shTorsoT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'torsoShadow', capabilities);

        return (
          <section
            key={group.id}
            className={`${
              isMobileViewport && !isMobileSelected ? 'hidden' : 'block'
            } rounded-xl border transition-colors ${
              activeGroupId === group.id || (isMobileViewport && isMobileSelected)
                ? 'bg-md-surface-lowest border-md-primary/50'
                : 'bg-md-surface-lowest border-md-outline-variant'
            }`}
          >
            {/* Desktop Header */}
            <div className="hidden lg:flex w-full min-h-[44px] px-3 py-2 items-center justify-between gap-2 border-b border-md-outline-variant/60">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={isOpen}
                className="flex items-center gap-2 min-w-0 cursor-pointer text-left hover:text-md-primary"
              >
                {isOpen ? (
                  <ChevronDown className="w-4 h-4 text-md-on-surface-variant shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-md-on-surface-variant shrink-0" />
                )}
                <span className="text-md-primary">{getGroupIcon(group.id)}</span>
                <span className="text-xs font-semibold text-md-on-surface truncate">
                  {group.label}
                </span>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={!canMirror}
                  onClick={() => onMirrorGroup(group, extreme)}
                  title={
                    canMirror
                      ? `Simetrizar este bloque a ${oppExtreme === 'plus1' ? '+1' : '−1'}`
                      : 'Simetría disponible solo en vista Frontal Yaw'
                  }
                  className={`min-h-[26px] px-2 py-0.5 text-[10px] font-medium rounded-md border flex items-center gap-1 transition-colors ${
                    canMirror
                      ? 'border-cyan-600/40 bg-cyan-500/12 hover:bg-cyan-500/22 text-cyan-900 dark:text-cyan-200 cursor-pointer'
                      : 'border-md-outline-variant bg-md-surface-container/60 text-md-on-surface-variant/40 cursor-not-allowed'
                  }`}
                >
                  <Copy className="w-3 h-3" />
                  <span>{oppExtreme === 'plus1' ? '→ +1' : '→ −1'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onResetGroup(group)}
                  title="Restablecer este bloque en este extremo"
                  className="min-h-[26px] px-1.5 py-0.5 text-[10px] rounded-md border border-md-outline-variant bg-md-surface-container hover:bg-md-surface-high text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Mobile Header */}
            <div className="lg:hidden px-3 py-2 flex items-center justify-between gap-2 border-b border-md-outline-variant/60">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-md-primary">{getGroupIcon(group.id)}</span>
                <span className="text-xs font-semibold text-md-on-surface truncate">
                  {group.label}
                </span>
                <span className="text-[10px] font-mono text-md-on-surface-variant shrink-0">
                  {extremeTag}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={!canMirror}
                  onClick={() => onMirrorGroup(group, extreme)}
                  title="Simetrizar bloque"
                  className={`p-1.5 rounded-lg border ${
                    canMirror
                      ? 'border-cyan-600/40 bg-cyan-500/12 text-cyan-900 dark:text-cyan-200 cursor-pointer'
                      : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant/40 cursor-not-allowed'
                  }`}
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onResetGroup(group)}
                  title="Restablecer bloque"
                  className="p-1.5 rounded-lg border border-md-outline-variant bg-md-surface-container text-md-on-surface-variant cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {isOpen && (
              <div className="p-3 space-y-3">
                {/* =========================================================
                    BLOCK 1: CABEZA Y ROSTRO (headFace)
                   ========================================================= */}
                {group.id === 'headFace' && (
                  <div className="space-y-3">
                    {/* Sub-card 1: Base de Cabeza (carries whole head) */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-primary">
                          Base de la Cabeza
                        </span>
                        <span className="text-[10px] font-mono text-md-on-surface-variant">
                          guía toda la cabeza
                        </span>
                      </div>
                      {filter.showHorizontal && (
                        <>
                          <GroupSlider
                            label="Desplazamiento cabeza (ΔX)"
                            value={headBaseT.dx}
                            min={-60}
                            max={60}
                            step={0.5}
                            unit="px"
                            onChange={(nextDx) =>
                              onApplyGroupDelta(group, {
                                dispDelta: nextDx - headBaseT.dx,
                                targetSubGroup: 'headBase',
                              })
                            }
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:headBase:dx',
                                    label: 'Cabeza base · ΔX',
                                    slot: 'headBase',
                                    field: 'dx',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: headBaseT.dx,
                                    min: -60,
                                    max: 60,
                                    unit: 'px',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) =>
                                      onApplyGroupDelta(group, {
                                        dispDelta: v - headBaseT.dx,
                                        targetSubGroup: 'headBase',
                                      }),
                                  })
                                : undefined
                            }
                          />
                          <GroupSlider
                            label="Compresión cabeza (W%)"
                            value={headBaseT.scaleX}
                            min={0.65}
                            max={1.35}
                            step={0.01}
                            unit="%"
                            displayValue={(headBaseT.scaleX * 100).toFixed(0)}
                            onChange={(nextSX) => {
                              const cur = Math.max(0.1, headBaseT.scaleX);
                              const target = Math.max(0.65, Math.min(1.35, nextSX));
                              onApplyGroupDelta(group, {
                                scaleFactor: target / cur,
                                targetSubGroup: 'headBase',
                              });
                            }}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:headBase:scaleX',
                                    label: 'Cabeza base · W%',
                                    slot: 'headBase',
                                    field: 'scaleX',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: headBaseT.scaleX * 100,
                                    min: 0.65,
                                    max: 1.35,
                                    unit: '%',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) =>
                                      onApplyGroupDelta(group, {
                                        scaleFactor: Math.max(0.65, Math.min(1.35, v)) / Math.max(0.1, headBaseT.scaleX),
                                        targetSubGroup: 'headBase',
                                      }),
                                  })
                                : undefined
                            }
                          />
                        </>
                      )}
                      {filter.showVertical && (
                        <>
                          <GroupSlider
                            label="Desplazamiento cabeza (ΔY)"
                            value={headBaseT.dy}
                            min={-60}
                            max={60}
                            step={0.5}
                            unit="px"
                            onChange={(nextDy) =>
                              onApplyGroupDelta(group, {
                                dispDelta: nextDy - headBaseT.dy,
                                targetSubGroup: 'headBase',
                              })
                            }
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:headBase:dy',
                                    label: 'Cabeza base · ΔY',
                                    slot: 'headBase',
                                    field: 'dy',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: headBaseT.dy,
                                    min: -60,
                                    max: 60,
                                    unit: 'px',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) =>
                                      onApplyGroupDelta(group, {
                                        dispDelta: v - headBaseT.dy,
                                        targetSubGroup: 'headBase',
                                      }),
                                  })
                                : undefined
                            }
                          />
                          <GroupSlider
                            label="Escorzo cabeza (H%)"
                            value={headBaseT.scaleY}
                            min={0.65}
                            max={1.35}
                            step={0.01}
                            unit="%"
                            displayValue={(headBaseT.scaleY * 100).toFixed(0)}
                            onChange={(nextSY) => {
                              const cur = Math.max(0.1, headBaseT.scaleY);
                              const target = Math.max(0.65, Math.min(1.35, nextSY));
                              onApplyGroupDelta(group, {
                                scaleFactor: target / cur,
                                targetSubGroup: 'headBase',
                              });
                            }}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:headBase:scaleY',
                                    label: 'Cabeza base · H%',
                                    slot: 'headBase',
                                    field: 'scaleY',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: headBaseT.scaleY * 100,
                                    min: 0.65,
                                    max: 1.35,
                                    unit: '%',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) =>
                                      onApplyGroupDelta(group, {
                                        scaleFactor: Math.max(0.65, Math.min(1.35, v)) / Math.max(0.1, headBaseT.scaleY),
                                        targetSubGroup: 'headBase',
                                      }),
                                  })
                                : undefined
                            }
                          />
                        </>
                      )}
                    </div>

                    {/* Sub-card 2: Cabello */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-on-surface">Cabello</span>
                        <span className="text-[10px] text-md-on-surface-variant">Front ↔ Back</span>
                      </div>
                      <GroupSlider
                        label={studioAxis === 'yaw' ? 'Paralaje cabello X' : 'Paralaje cabello Y'}
                        value={hairParallax}
                        min={-40}
                        max={40}
                        step={0.5}
                        unit="px"
                        onChange={(nextPx) =>
                          onApplyGroupDelta(group, {
                            parallaxDelta: nextPx - hairParallax,
                            targetSubGroup: 'hair',
                          })
                        }
                      />
                    </div>

                    {/* Sub-card 3: Rasgos faciales */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-on-surface">
                          Rasgos Faciales
                        </span>
                        <span className="text-[10px] text-md-on-surface-variant">ojos, cejas, nariz</span>
                      </div>
                      {filter.showHorizontal && (
                        <>
                          <GroupSlider
                            label="Desplazamiento rasgos X (ΔX)"
                            value={faceT.dx}
                            min={-40}
                            max={40}
                            step={0.5}
                            unit="px"
                            onChange={(nextDx) =>
                              onApplyGroupDelta(group, {
                                dispDelta: nextDx - faceT.dx,
                                targetSubGroup: 'face',
                              })
                            }
                          />
                          <GroupSlider
                            label="Paralaje rasgos X"
                            value={faceParallax}
                            min={-30}
                            max={30}
                            step={0.5}
                            unit="px"
                            onChange={(nextPx) =>
                              onApplyGroupDelta(group, {
                                parallaxDelta: nextPx - faceParallax,
                                targetSubGroup: 'face',
                              })
                            }
                          />
                          <GroupSlider
                            label="Compresión rasgos (W%)"
                            value={faceT.scaleX}
                            min={0.65}
                            max={1.35}
                            step={0.01}
                            unit="%"
                            displayValue={(faceT.scaleX * 100).toFixed(0)}
                            onChange={(nextSX) => {
                              const cur = Math.max(0.1, faceT.scaleX);
                              const target = Math.max(0.65, Math.min(1.35, nextSX));
                              onApplyGroupDelta(group, {
                                scaleFactor: target / cur,
                                targetSubGroup: 'face',
                              })
                            }}
                          />
                        </>
                      )}
                      {filter.showVertical && (
                        <>
                          <GroupSlider
                            label="Desplazamiento rasgos Y (ΔY)"
                            value={faceT.dy}
                            min={-40}
                            max={40}
                            step={0.5}
                            unit="px"
                            onChange={(nextDy) =>
                              onApplyGroupDelta(group, {
                                dispDelta: nextDy - faceT.dy,
                                targetSubGroup: 'face',
                              })
                            }
                          />
                          <GroupSlider
                            label="Paralaje rasgos Y"
                            value={faceParallax}
                            min={-30}
                            max={30}
                            step={0.5}
                            unit="px"
                            onChange={(nextPx) =>
                              onApplyGroupDelta(group, {
                                parallaxDelta: nextPx - faceParallax,
                                targetSubGroup: 'face',
                              })
                            }
                          />
                        </>
                      )}
                    </div>

                    {/* Sub-card 4: Sombra frente */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-on-surface">
                          Sombra de la Frente
                        </span>
                        <span className="text-[10px] text-md-on-surface-variant">sombreo</span>
                      </div>
                      <GroupSlider
                        label={
                          studioAxis === 'yaw'
                            ? 'Desplazamiento sombra frente (ΔX)'
                            : 'Desplazamiento sombra frente (ΔY)'
                        }
                        value={studioAxis === 'yaw' ? shForeheadT.dx : shForeheadT.dy}
                        min={-30}
                        max={30}
                        step={0.5}
                        unit="px"
                        onChange={(nextVal) => {
                          const cur = studioAxis === 'yaw' ? shForeheadT.dx : shForeheadT.dy;
                          onApplyGroupDelta(group, {
                            dispDelta: nextVal - cur,
                            targetSubGroup: 'foreheadShadow',
                          });
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* =========================================================
                    BLOCK 2: CUELLO Y CAMISA (neckCollar)
                   ========================================================= */}
                {group.id === 'neckCollar' && (
                  <div className="space-y-3">
                    {/* Sub-card 1: Cuello Base (with Dynamic Geometric Safe Range) */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-primary">
                          Cuello ({studioAxis === 'yaw' ? 'Yaw' : 'Pitch'})
                        </span>
                        <div className="flex items-center gap-1">
                          <span
                            className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30"
                            title={`Rango seguro dinámico calculado: [${neckSafeRange.minDx}px, ${neckSafeRange.maxDx}px]`}
                          >
                            Rango: {neckSafeRange.minDx} a +{neckSafeRange.maxDx}px
                          </span>
                        </div>
                      </div>

                      {filter.showHorizontal && (
                        <>
                          <GroupSlider
                            label="Desplazamiento cuello (ΔX)"
                            hint={
                              neckSafeRange.hasCollarBounds
                                ? `Acotado a abertura de camisa (${Math.round(neckSafeRange.collarW)}px vs cuello ${Math.round(neckSafeRange.neckW)}px)`
                                : 'Acotado por proporción geométrica segura'
                            }
                            value={neckT.dx}
                            min={neckSafeRange.minDx}
                            max={neckSafeRange.maxDx}
                            step={0.5}
                            unit="px"
                            onChange={(nextDx) => onUpdateNeckHeadTransform({ dx: nextDx })}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:neck:dx',
                                    label: 'Cuello · ΔX',
                                    slot: 'neck',
                                    field: 'dx',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: neckT.dx,
                                    min: neckSafeRange.minDx,
                                    max: neckSafeRange.maxDx,
                                    unit: 'px',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) => onUpdateNeckHeadTransform({ dx: v }),
                                  })
                                : undefined
                            }
                          />
                          <GroupSlider
                            label="Compresión / anchura (W%)"
                            value={neckT.scaleX}
                            min={0.65}
                            max={1.35}
                            step={0.01}
                            unit="%"
                            displayValue={(neckT.scaleX * 100).toFixed(0)}
                            onChange={(scaleX) => onUpdateNeckHeadTransform({ scaleX })}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:neck:scaleX',
                                    label: 'Cuello · W%',
                                    slot: 'neck',
                                    field: 'scaleX',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: neckT.scaleX * 100,
                                    min: 0.65,
                                    max: 1.35,
                                    unit: '%',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) => onUpdateNeckHeadTransform({ scaleX: v }),
                                  })
                                : undefined
                            }
                          />
                          {bodyYawNeck && onUpdateBodyYawNeck && (
                            <GroupSlider
                              label="Inclinación clavicular cuello (°)"
                              value={bodyYawNeck.rotation ?? 0}
                              min={-15}
                              max={15}
                              step={0.5}
                              unit="°"
                              onChange={(rotation) =>
                                onUpdateBodyYawNeck(extreme, { rotation })
                              }
                            />
                          )}
                        </>
                      )}

                      {filter.showVertical && (
                        <>
                          <GroupSlider
                            label="Desplazamiento cuello (ΔY)"
                            value={neckT.dy}
                            min={-60}
                            max={60}
                            step={0.5}
                            unit="px"
                            onChange={(dy) => onUpdateNeckHeadTransform({ dy })}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:neck:dy',
                                    label: 'Cuello · ΔY',
                                    slot: 'neck',
                                    field: 'dy',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: neckT.dy,
                                    min: -60,
                                    max: 60,
                                    unit: 'px',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) => onUpdateNeckHeadTransform({ dy: v }),
                                  })
                                : undefined
                            }
                          />
                          <GroupSlider
                            label="Altura / escorzo (H%)"
                            value={neckT.scaleY}
                            min={0.65}
                            max={1.35}
                            step={0.01}
                            unit="%"
                            displayValue={(neckT.scaleY * 100).toFixed(0)}
                            onChange={(scaleY) => onUpdateNeckHeadTransform({ scaleY })}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:neck:scaleY',
                                    label: 'Cuello · H%',
                                    slot: 'neck',
                                    field: 'scaleY',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: neckT.scaleY * 100,
                                    min: 0.65,
                                    max: 1.35,
                                    unit: '%',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) => onUpdateNeckHeadTransform({ scaleY: v }),
                                  })
                                : undefined
                            }
                          />
                          {bodyPitchCerv && onUpdateBodyPitchCervical && (
                            <GroupSlider
                              label="Inclinación cervical clavicular (°)"
                              value={bodyPitchCerv.rotation ?? 0}
                              min={-15}
                              max={15}
                              step={0.5}
                              unit="°"
                              onChange={(rotation) =>
                                onUpdateBodyPitchCervical(extreme, { rotation })
                              }
                            />
                          )}
                        </>
                      )}
                    </div>

                    {/* Sub-card 2: Camisa Front ↔ Back */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-on-surface">
                          Camisa / Cuello de Camisa
                        </span>
                        <span className="text-[10px] text-md-on-surface-variant">Front ↔ Back</span>
                      </div>
                      <GroupSlider
                        label={studioAxis === 'yaw' ? 'Paralaje camisa X' : 'Paralaje camisa Y'}
                        value={collarParallax}
                        min={-30}
                        max={30}
                        step={0.5}
                        unit="px"
                        onChange={(nextPx) =>
                          onApplyGroupDelta(group, {
                            parallaxDelta: nextPx - collarParallax,
                            targetSubGroup: 'collar',
                          })
                        }
                      />
                    </div>

                    {/* Sub-card 3: Sombra de Cuello */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-on-surface">
                          Sombra del Cuello
                        </span>
                        <span className="text-[10px] text-md-on-surface-variant">sombreo</span>
                      </div>
                      <GroupSlider
                        label={
                          studioAxis === 'yaw'
                            ? 'Desplazamiento sombra cuello (ΔX)'
                            : 'Desplazamiento sombra cuello (ΔY)'
                        }
                        value={studioAxis === 'yaw' ? shNeckT.dx : shNeckT.dy}
                        min={-30}
                        max={30}
                        step={0.5}
                        unit="px"
                        onChange={(nextVal) => {
                          const cur = studioAxis === 'yaw' ? shNeckT.dx : shNeckT.dy;
                          onApplyGroupDelta(group, {
                            dispDelta: nextVal - cur,
                            targetSubGroup: 'neckShadow',
                          });
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* =========================================================
                    BLOCK 3: CUERPO Y PIERNAS (bodyLegs)
                   ========================================================= */}
                {group.id === 'bodyLegs' && (
                  <div className="space-y-3">
                    {/* Sub-card 1: Torso */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-primary">Torso</span>
                        <span className="text-[10px] font-mono text-md-on-surface-variant">pecho</span>
                      </div>
                      {filter.showHorizontal && (
                        <>
                          <GroupSlider
                            label="Desplazamiento torso (ΔX)"
                            value={torsoT.dx}
                            min={-60}
                            max={60}
                            step={0.5}
                            unit="px"
                            onChange={(nextDx) =>
                              onApplyGroupDelta(group, {
                                dispDelta: nextDx - torsoT.dx,
                                targetSubGroup: 'torso',
                              })
                            }
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:torso:dx',
                                    label: 'Torso · ΔX',
                                    slot: 'torso',
                                    field: 'dx',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: torsoT.dx,
                                    min: -60,
                                    max: 60,
                                    unit: 'px',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) =>
                                      onApplyGroupDelta(group, {
                                        dispDelta: v - torsoT.dx,
                                        targetSubGroup: 'torso',
                                      }),
                                  })
                                : undefined
                            }
                          />
                          <GroupSlider
                            label="Compresión horizontal (W%)"
                            value={torsoT.scaleX}
                            min={0.65}
                            max={1.35}
                            step={0.01}
                            unit="%"
                            displayValue={(torsoT.scaleX * 100).toFixed(0)}
                            onChange={(nextSX) => {
                              const cur = Math.max(0.1, torsoT.scaleX);
                              const target = Math.max(0.65, Math.min(1.35, nextSX));
                              onApplyGroupDelta(group, {
                                scaleFactor: target / cur,
                                targetSubGroup: 'torso',
                              });
                            }}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:torso:scaleX',
                                    label: 'Torso · W%',
                                    slot: 'torso',
                                    field: 'scaleX',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: torsoT.scaleX * 100,
                                    min: 0.65,
                                    max: 1.35,
                                    unit: '%',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) =>
                                      onApplyGroupDelta(group, {
                                        scaleFactor: Math.max(0.65, Math.min(1.35, v)) / Math.max(0.1, torsoT.scaleX),
                                        targetSubGroup: 'torso',
                                      }),
                                  })
                                : undefined
                            }
                          />
                        </>
                      )}
                      {filter.showVertical && (
                        <>
                          <GroupSlider
                            label="Desplazamiento torso (ΔY)"
                            value={torsoT.dy}
                            min={-60}
                            max={60}
                            step={0.5}
                            unit="px"
                            onChange={(nextDy) =>
                              onApplyGroupDelta(group, {
                                dispDelta: nextDy - torsoT.dy,
                                targetSubGroup: 'torso',
                              })
                            }
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:torso:dy',
                                    label: 'Torso · ΔY',
                                    slot: 'torso',
                                    field: 'dy',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: torsoT.dy,
                                    min: -60,
                                    max: 60,
                                    unit: 'px',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) =>
                                      onApplyGroupDelta(group, {
                                        dispDelta: v - torsoT.dy,
                                        targetSubGroup: 'torso',
                                      }),
                                  })
                                : undefined
                            }
                          />
                          <GroupSlider
                            label="Compresión vertical (H%)"
                            value={torsoT.scaleY}
                            min={0.65}
                            max={1.35}
                            step={0.01}
                            unit="%"
                            displayValue={(torsoT.scaleY * 100).toFixed(0)}
                            onChange={(nextSY) => {
                              const cur = Math.max(0.1, torsoT.scaleY);
                              const target = Math.max(0.65, Math.min(1.35, nextSY));
                              onApplyGroupDelta(group, {
                                scaleFactor: target / cur,
                                targetSubGroup: 'torso',
                              });
                            }}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'ug:torso:scaleY',
                                    label: 'Torso · H%',
                                    slot: 'torso',
                                    field: 'scaleY',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: torsoT.scaleY * 100,
                                    min: 0.65,
                                    max: 1.35,
                                    unit: '%',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (v) =>
                                      onApplyGroupDelta(group, {
                                        scaleFactor: Math.max(0.65, Math.min(1.35, v)) / Math.max(0.1, torsoT.scaleY),
                                        targetSubGroup: 'torso',
                                      }),
                                  })
                                : undefined
                            }
                          />
                        </>
                      )}
                    </div>

                    {/* Sub-card 2: Capa */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-on-surface">Capa</span>
                        <span className="text-[10px] text-md-on-surface-variant">Front ↔ Back</span>
                      </div>
                      <GroupSlider
                        label={studioAxis === 'yaw' ? 'Paralaje capa X' : 'Paralaje capa Y'}
                        value={cloakParallax}
                        min={-40}
                        max={40}
                        step={0.5}
                        unit="px"
                        onChange={(nextPx) =>
                          onApplyGroupDelta(group, {
                            parallaxDelta: nextPx - cloakParallax,
                            targetSubGroup: 'cloak',
                          })
                        }
                      />
                    </div>

                    {/* Sub-card 3: Piernas */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-on-surface">Piernas</span>
                        <span className="text-[10px] text-md-on-surface-variant">independientes</span>
                      </div>
                      {studioAxis === 'yaw' ? (
                        <>
                          <GroupSlider
                            label="Desplazamiento piernas (ΔX)"
                            value={legsT.dx}
                            min={-40}
                            max={40}
                            step={0.5}
                            unit="px"
                            onChange={(nextDx) =>
                              onApplyGroupDelta(group, {
                                dispDelta: nextDx - legsT.dx,
                                targetSubGroup: 'legs',
                              })
                            }
                          />
                          <GroupSlider
                            label="Escala piernas (W%)"
                            value={legsT.scaleX}
                            min={0.7}
                            max={1.3}
                            step={0.01}
                            unit="%"
                            displayValue={(legsT.scaleX * 100).toFixed(0)}
                            onChange={(nextSX) => {
                              const cur = Math.max(0.1, legsT.scaleX);
                              const target = Math.max(0.7, Math.min(1.3, nextSX));
                              onApplyGroupDelta(group, {
                                scaleFactor: target / cur,
                                targetSubGroup: 'legs',
                              })
                            }}
                          />
                        </>
                      ) : (
                        <div className="flex items-center gap-2 p-2 rounded-md bg-md-surface-lowest border border-md-outline-variant/60 text-[11px] text-md-on-surface-variant">
                          <Info className="w-3.5 h-3.5 text-md-primary shrink-0" />
                          <span>
                            Las piernas permanecen fijas en Pitch para anclar el peso del personaje al suelo.
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Sub-card 4: Sombra del torso */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-on-surface">
                          Sombra del Torso
                        </span>
                        <span className="text-[10px] text-md-on-surface-variant">sombreo</span>
                      </div>
                      <GroupSlider
                        label={
                          studioAxis === 'yaw'
                            ? 'Desplazamiento sombra torso (ΔX)'
                            : 'Desplazamiento sombra torso (ΔY)'
                        }
                        value={studioAxis === 'yaw' ? shTorsoT.dx : shTorsoT.dy}
                        min={-30}
                        max={30}
                        step={0.5}
                        unit="px"
                        onChange={(nextVal) => {
                          const cur = studioAxis === 'yaw' ? shTorsoT.dx : shTorsoT.dy;
                          onApplyGroupDelta(group, {
                            dispDelta: nextVal - cur,
                            targetSubGroup: 'torsoShadow',
                          });
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* =========================================================
                    BLOCK 4: BRAZOS (arms) - Strict active-axis motion
                   ========================================================= */}
                {group.id === 'arms' && (
                  <div className="space-y-3">
                    {/* Resting Arms Lock Mode in -1 / +1 */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {studioLockRestingArms ? (
                            <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-md-on-surface">
                            Brazos en Reposo al editar {extremeTag}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleStudioLockRestingArms?.()}
                          className={`min-h-[26px] px-2.5 py-0.5 text-[10px] font-medium rounded-full border transition-colors cursor-pointer ${
                            studioLockRestingArms
                              ? 'border-emerald-600/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                              : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant'
                          }`}
                        >
                          {studioLockRestingArms ? 'Activado' : 'Desactivado'}
                        </button>
                      </div>
                      <div className="p-1.5 rounded bg-md-surface-lowest border border-md-outline-variant/60 text-[10px] text-md-on-surface-variant font-mono leading-tight">
                        {armRestingRuleLabel}
                      </div>
                    </div>

                    {/* ONLY active-axis motion sliders */}
                    <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-primary">
                          {studioAxis === 'yaw'
                            ? 'Movimiento Horizontal de Brazos'
                            : 'Movimiento Vertical / Deformación de Brazos'}
                        </span>
                        <span className="text-[10px] text-md-on-surface-variant">eje activo</span>
                      </div>

                      {studioAxis === 'yaw' ? (
                        <>
                          <GroupSlider
                            label="Separación / Avance brazos (X)"
                            value={summary.armDepthSpread}
                            min={-60}
                            max={60}
                            step={0.5}
                            unit="px"
                            onChange={(nextSpread) =>
                              onApplyGroupDelta(group, {
                                armDepthSpreadDelta: nextSpread - summary.armDepthSpread,
                              })
                            }
                            comparison={
                              compareEnabled
                                ? buildGroupSliderComparison({
                                    id: 'ug:arms:spread',
                                    label: 'Brazos · Separación X',
                                    group,
                                    field: 'armDepthSpread',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: summary.armDepthSpread,
                                    min: -60,
                                    max: 60,
                                    unit: 'px',
                                    capabilities,
                                    onApplyVal: (v) =>
                                      onApplyGroupDelta(group, {
                                        armDepthSpreadDelta: v - summary.armDepthSpread,
                                      }),
                                  })
                                : undefined
                            }
                          />
                          <div className="space-y-1">
                            <GroupSlider
                              label="Escorzo relativo de brazos (Izq ↔ Der)"
                              value={summary.armForeshorten}
                              min={-0.5}
                              max={0.5}
                              step={0.01}
                              unit=""
                              displayValue={`${summary.armForeshorten > 0 ? '+' : ''}${(summary.armForeshorten * 100).toFixed(0)}%`}
                              onChange={(nextFs) =>
                                onApplyGroupDelta(group, {
                                  armForeshortenDelta: nextFs - summary.armForeshorten,
                                })
                              }
                              comparison={
                                compareEnabled
                                  ? buildGroupSliderComparison({
                                      id: 'ug:arms:foreshorten',
                                      label: 'Brazos · Escorzo',
                                      group,
                                      field: 'armForeshorten',
                                      activeAng: ang,
                                      refAng: referenceAng,
                                      studioAxis,
                                      extreme,
                                      profile,
                                      currentDisplayVal: summary.armForeshorten * 100,
                                      min: -0.5,
                                      max: 0.5,
                                      unit: '%',
                                      decimals: 0,
                                      capabilities,
                                      onApplyVal: (v) =>
                                        onApplyGroupDelta(group, {
                                          armForeshortenDelta: v - summary.armForeshorten,
                                        }),
                                    })
                                  : undefined
                              }
                            />
                            <div className="flex justify-between text-[10px] font-mono text-md-on-surface-variant px-0.5">
                              <span>Der {summary.armRightScaleXPct}%</span>
                              <span>Izq {summary.armLeftScaleXPct}%</span>
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <GroupSlider
                            label="Descenso hombro / clavícula (ΔY)"
                            value={summary.avgDisplacement}
                            min={-60}
                            max={60}
                            step={0.5}
                            unit="px"
                            onChange={(nextDisp) =>
                              onApplyGroupDelta(group, {
                                dispDelta: nextDisp - summary.avgDisplacement,
                              })
                            }
                            comparison={
                              compareEnabled
                                ? buildGroupSliderComparison({
                                    id: 'ug:arms:dispY',
                                    label: 'Brazos · Descenso Y',
                                    group,
                                    field: 'avgDisplacement',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: summary.avgDisplacement,
                                    min: -60,
                                    max: 60,
                                    unit: 'px',
                                    capabilities,
                                    onApplyVal: (v) =>
                                      onApplyGroupDelta(group, {
                                        dispDelta: v - summary.avgDisplacement,
                                      }),
                                  })
                                : undefined
                            }
                          />
                          <GroupSlider
                            label="Rotación compensatoria hombro (°)"
                            value={summary.armAvgRotDeg}
                            min={-20}
                            max={20}
                            step={0.5}
                            unit="°"
                            onChange={(nextRot) =>
                              onApplyGroupDelta(group, {
                                armFollowRotDelta: nextRot - summary.armAvgRotDeg,
                              })
                            }
                            comparison={
                              compareEnabled
                                ? buildGroupSliderComparison({
                                    id: 'ug:arms:rot',
                                    label: 'Brazos · Rotación',
                                    group,
                                    field: 'armAvgRotDeg',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: summary.armAvgRotDeg,
                                    min: -20,
                                    max: 20,
                                    unit: '°',
                                    capabilities,
                                    onApplyVal: (v) =>
                                      onApplyGroupDelta(group, {
                                        armFollowRotDelta: v - summary.armAvgRotDeg,
                                      }),
                                  })
                                : undefined
                            }
                          />
                          {(() => {
                            const curOverlap =
                              getBodyPitchKeys(profile, ang).forearmPitchOverlap?.[extreme]?.right ?? 0;
                            return (
                              <GroupSlider
                                label="Solapamiento codo / antebrazo (px)"
                                value={curOverlap}
                                min={-20}
                                max={20}
                                step={0.5}
                                unit="px"
                                onChange={(nextOv) => {
                                  onUpdateBodyPitchForearmOverlap?.(extreme, 'both', nextOv);
                                }}
                              />
                            );
                          })()}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Collapsible piece drawer for individual editing */}
                <div className="pt-1 border-t border-md-outline-variant/60">
                  <button
                    type="button"
                    onClick={() => togglePieces(group.id)}
                    className="inline-flex items-center gap-1.5 text-[11px] text-md-on-surface-variant hover:text-md-primary cursor-pointer transition-colors"
                  >
                    {openPiecesDrawer[group.id] ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>Editar elemento individual ({group.slots.length})</span>
                  </button>
                  {openPiecesDrawer[group.id] && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {group.slots.map((slotId) => {
                        const lbl = getSlotMeta(slotId, customSlots, ang).label.split(' (')[0];
                        return (
                          <button
                            key={slotId}
                            type="button"
                            onClick={() => onEnterPieceMode(slotId)}
                            className="px-2 py-1 text-[11px] rounded-md border border-md-outline-variant bg-md-surface-lowest hover:border-md-primary text-md-on-surface cursor-pointer transition-colors"
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        );
      })}

      {/* Material 3 Bottom Navigation Bar in Extremes (< lg) */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-md-outline-variant bg-md-surface-container/95 backdrop-blur-md pb-safe">
        <div className="flex items-center justify-between gap-1 px-1.5 h-14 overflow-x-auto no-scrollbar">
          {groups.map((g) => {
            const selected = resolvedMobileGroupId === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setMobileGroupId(g.id)}
                className={`min-w-[50px] min-h-[44px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[10px] transition-colors cursor-pointer shrink-0 ${
                  selected ? 'text-md-on-surface font-semibold' : 'text-md-on-surface-variant'
                }`}
              >
                <span
                  className={`px-3 py-0.5 rounded-full transition-colors ${
                    selected
                      ? 'bg-md-secondary-container text-md-on-secondary-container'
                      : 'bg-transparent'
                  }`}
                >
                  {getGroupIcon(g.id)}
                </span>
                <span className="truncate">{SHORT_GROUP_LABELS[g.id] ?? g.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
