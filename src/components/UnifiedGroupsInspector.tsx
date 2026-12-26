import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  HelpCircle,
  Moon,
  MoreHorizontal,
  RotateCcw,
  Shirt,
  SlidersHorizontal,
  Smile,
  Sparkles,
} from 'lucide-react';
import {
  extractForearmRuleKey,
  resolveArmEffectiveRule,
  resolveForearmLinkRule,
} from '../rig/armResolver';
import { resolveArmLayerPaths } from '../rig/renderer';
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
  computeGroupSummary,
  getVisibleControlsForAxis,
  readSlotTransformFromProfile,
  resolveStudioGroups,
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
    case 'headBase':
      return <Smile className="w-4 h-4" />;
    case 'hair':
      return <Sparkles className="w-4 h-4" />;
    case 'face':
      return <Eye className="w-4 h-4" />;
    case 'shadows':
      return <Moon className="w-4 h-4" />;
    case 'neck':
      return <ArrowUpDown className="w-4 h-4" />;
    case 'body':
      return <Shirt className="w-4 h-4" />;
    case 'arms':
      return <Activity className="w-4 h-4" />;
    default:
      return <SlidersHorizontal className="w-4 h-4" />;
  }
}

interface GroupSliderProps {
  label: string;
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
        <span className="text-md-on-surface-variant leading-snug lg:truncate">{label}</span>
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

interface UnifiedGroupsInspectorProps {
  ang: HeadAngle;
  studioAxis: StudioAxis;
  extreme: KeyExtreme;
  profile: RigPoseProfile;
  capabilities?: RigCapabilities;
  rigDefinition?: RigDefinition;
  bundle?: RigAssetBundle;
  expr?: ExpressionState;
  activeGroupId?: StudioGroupId;
  onApplyGroupDelta: (group: StudioGroupDescriptor, delta: GroupAxisDeltaInput) => void;
  onMirrorGroup: (group: StudioGroupDescriptor, fromExtreme: KeyExtreme) => void;
  onResetGroup: (group: StudioGroupDescriptor) => void;
  onUpdateNeckHeadTransform: (patch: { dx?: number; dy?: number; scaleX?: number; scaleY?: number }) => void;
  onUpdateBodyYawNeck: (extreme: 'minus1' | 'plus1', patch: Partial<CervicalBodyYawAdjust>) => void;
  onUpdateBodyPitchCervical: (extreme: 'minus1' | 'plus1', patch: Partial<CervicalBodyPitchAdjust>) => void;
  onUpdateBodyPitchForearmOverlap?: (
    extreme: 'minus1' | 'plus1',
    side: 'right' | 'left' | 'both',
    overlapPx: number
  ) => void;
  onUpdateSlotTransform?: (slotId: RigSlotId, patch: Partial<LayerKeyTransform>) => void;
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
  onApplyGroupDelta,
  onMirrorGroup,
  onResetGroup,
  onUpdateNeckHeadTransform,
  onUpdateBodyYawNeck,
  onUpdateBodyPitchCervical,
  onUpdateBodyPitchForearmOverlap,
  onUpdateSlotTransform,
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
  const [showNeckFineTune, setShowNeckFineTune] = useState(false);
  const [propagateHeadChildren, setPropagateHeadChildren] = useState(true);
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
    () => activeGroupId ?? groups[0]?.id ?? 'headBase'
  );
  const [mobileShowHelp, setMobileShowHelp] = useState(false);
  const [mobileShowActions, setMobileShowActions] = useState(false);
  const [mobileSubTab, setMobileSubTab] = useState<string | null>(null);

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
      setMobileSubTab(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroupId]);

  const resolvedMobileGroupId = groups.some((g) => g.id === mobileGroupId)
    ? mobileGroupId
    : (groups[0]?.id ?? 'headBase');

  const SHORT_GROUP_LABELS: Record<StudioGroupId, string> = {
    headBase: 'Cabeza',
    hair: 'Cabello',
    face: 'Cara',
    shadows: 'Sombras',
    neck: 'Cuello',
    body: 'Cuerpo',
    arms: 'Brazos',
  };

  const [expandedGroups, setExpandedGroups] = useState<Partial<Record<StudioGroupId, boolean>>>(() => ({
    headBase: true,
    hair: false,
    face: false,
    shadows: false,
    neck: true,
    body: true,
    arms: true,
    ...(activeGroupId ? { [activeGroupId]: true } : {}),
  }));

  const toggleGroup = (id: StudioGroupId) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (extreme === 'zero') {
    return (
      <div className="space-y-3 pb-20 lg:pb-0">
        <div className="p-3 rounded-xl bg-md-surface-lowest border border-emerald-600/35 dark:border-emerald-500/25 space-y-2.5">
          <p className="text-xs text-md-on-surface font-medium">
            Pose neutra de referencia (0) en {HEAD_ANGLE_LABELS[ang]}
          </p>
          <p className="text-[11px] text-md-on-surface-variant leading-relaxed">
            La edición unificada por grupos calibra los extremos{' '}
            <span className="font-mono text-md-on-surface">−1</span> y{' '}
            <span className="font-mono text-md-on-surface">+1</span> en{' '}
            {studioAxis === 'yaw' ? 'Yaw (horizontal)' : 'Pitch (vertical)'}.
            Si necesitas mover una pieza en reposo, selecciónala abajo o en Capas.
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

        <div className="space-y-2">
          {groups.map((g) => (
            <div
              key={g.id}
              className={`${
                isMobileViewport && resolvedMobileGroupId !== g.id ? 'hidden' : 'block'
              } p-2.5 rounded-xl bg-md-surface-lowest border border-md-outline-variant space-y-2.5`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-md-on-surface">{g.label}</span>
                <span className="text-[10px] font-mono text-md-on-surface-variant">{g.slots.length} pzs</span>
              </div>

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

              {g.id === 'face' && onUpdateFacialRigRules && (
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
                    <span>Recortar pupilas dentro de la esclerótica</span>
                  </label>
                </div>
              )}

              {g.id === 'shadows' && onUpdateShadowRigRules && (
                <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5">
                  <span className="text-[11px] font-semibold text-md-on-surface block">
                    Reglas estructurales de sombras (todo el rig)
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
                  {capabilities?.availableBodySlots.includes('torsoShadow') && (() => {
                    const effTsh = resolveEffectiveTorsoShadowOffsetX(rigDefinition, expr) ?? 0;
                    const hasManual = rigDefinition?.shadowRigRules?.torsoShadowOffsetX != null;
                    return (
                      <div className="space-y-1 pt-1 border-t border-md-outline-variant/80">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-md-on-surface-variant">Sombra base del torso (X)</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono tabular-nums text-md-on-surface">
                              {effTsh > 0 ? `+${effTsh}` : effTsh}px
                              {!hasManual ? ' (auto)' : ''}
                            </span>
                            {hasManual && (
                              <button
                                type="button"
                                onClick={() => onUpdateShadowRigRules({ torsoShadowOffsetX: null })}
                                className="text-[10px] text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                              >
                                Auto
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          value={effTsh}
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

              <div className="flex flex-wrap gap-1.5">
                {g.slots.map((slotId) => {
                  const lbl = getSlotMeta(slotId, customSlots, ang).label.split(' (')[0];
                  return (
                    <button
                      key={slotId}
                      type="button"
                      onClick={() => onEnterPieceMode(slotId)}
                      className="min-h-[38px] lg:min-h-[32px] px-2.5 lg:px-2 py-1 text-[11px] rounded-lg border border-md-outline-variant bg-md-surface-container hover:border-md-primary/50 hover:text-md-primary text-md-on-surface cursor-pointer transition-colors"
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Material 3 Bottom Navigation Bar for Groups in Pose 0 (< lg) */}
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

  const extremeTag = extreme === 'plus1' ? '+1' : '−1';

  return (
    <div className="space-y-2.5 pb-20 lg:pb-0">

      <div className="hidden lg:flex items-center justify-between gap-2 px-0.5 text-[11px] text-md-on-surface-variant">
        <span>
          {studioAxis === 'yaw'
            ? `Controles horizontales (${extremeTag})`
            : `Controles verticales (${extremeTag})`}
        </span>
        <span className="text-[10px] text-md-on-surface-variant/80">Toca una pieza para modo individual</span>
      </div>

      {groups.map((group) => {
        const isMobileSelected = resolvedMobileGroupId === group.id;
        const isOpen = isMobileViewport
          ? isMobileSelected
          : (expandedGroups[group.id] ?? (group.id === activeGroupId));
        const summary = computeGroupSummary(group, profile, ang, studioAxis, extreme, capabilities);

        // Dual neck readouts
        const neckHeadT =
          group.id === 'neck'
            ? readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'neck', capabilities)
            : null;
        const bodyYawNeck =
          group.id === 'neck' && studioAxis === 'yaw'
            ? getBodyPoseKeys(profile, ang).bodyNeckAdjust?.[extreme] || {}
            : null;
        const bodyPitchCerv =
          group.id === 'neck' && studioAxis === 'pitch'
            ? getBodyPitchKeys(profile, ang).cervicalAdjust?.[extreme] || {}
            : null;

        const shadowSlots = group.id === 'shadows' ? group.slots : [];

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
            {/* Desktop accordion header */}
            <button
              type="button"
              onClick={() => toggleGroup(group.id)}
              aria-expanded={isOpen}
              className="hidden lg:flex w-full min-h-[44px] px-3 py-2 items-center justify-between gap-2 text-left cursor-pointer hover:bg-md-surface-container rounded-xl"
            >
              <div className="flex items-center gap-2 min-w-0">
                {isOpen ? (
                  <ChevronDown className="w-4 h-4 text-md-on-surface-variant shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-md-on-surface-variant shrink-0" />
                )}
                <span className="text-xs font-semibold text-md-on-surface truncate">
                  {group.label}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-[11px] text-md-on-surface-variant">
                {group.id === 'neck' ? (
                  <span>
                    {studioAxis === 'yaw'
                      ? `ΔX ${neckHeadT ? neckHeadT.dx.toFixed(0) : 0} · W ${Math.round((neckHeadT?.scaleX ?? 1) * 100)}%`
                      : `ΔY ${neckHeadT ? neckHeadT.dy.toFixed(0) : 0} · H ${Math.round((neckHeadT?.scaleY ?? 1) * 100)}%`}
                  </span>
                ) : group.id === 'shadows' ? (
                  <span>
                    {shadowSlots.length} {shadowSlots.length === 1 ? 'capa' : 'capas'}
                  </span>
                ) : (
                  <>
                    <span>
                      {studioAxis === 'yaw' ? 'ΔX' : 'ΔY'}{' '}
                      {summary.avgDisplacement > 0
                        ? `+${summary.avgDisplacement.toFixed(1)}`
                        : summary.avgDisplacement.toFixed(1)}
                    </span>
                    <span className="text-md-outline">·</span>
                    <span>
                      {studioAxis === 'yaw' ? 'W' : 'H'} {summary.avgScalePct.toFixed(0)}%
                    </span>
                  </>
                )}
              </div>
            </button>

            {/* Mobile compact header with ? help and ⋯ actions */}
            <div className="lg:hidden px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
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
                  onClick={() => setMobileShowHelp((v) => !v)}
                  aria-label="Mostrar ayuda del grupo"
                  className={`p-1.5 rounded-lg border cursor-pointer ${
                    mobileShowHelp
                      ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                      : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMobileShowActions((v) => !v)}
                  aria-label="Más acciones del grupo"
                  className={`p-1.5 rounded-lg border cursor-pointer ${
                    mobileShowActions
                      ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                      : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant'
                  }`}
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {isOpen && (
              <div className="px-3 pb-3 pt-1.5 border-t border-md-outline-variant space-y-3">
                <p className={`${isMobileViewport && !mobileShowHelp ? 'hidden' : 'block'} text-[11px] text-md-on-surface-variant leading-snug`}>
                  {group.description}
                </p>

                {/* Mobile-only sub-chips for Cuello and Sombras so only 1 card shows at a time */}
                {isMobileViewport && group.id === 'neck' && (
                  <div className="flex gap-1 overflow-x-auto no-scrollbar">
                    {(
                      [
                        ['neck', 'Cuello'],
                        ['collar', 'Camisa'],
                      ] as const
                    ).map(([id, lbl]) => {
                      const active = (mobileSubTab ?? 'neck') === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setMobileSubTab(id)}
                          className={`px-2.5 py-1 text-[11px] rounded-lg border whitespace-nowrap cursor-pointer ${
                            active
                              ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                )}

                {isMobileViewport && group.id === 'arms' && onUpdateArmConfig && (
                  <div className="flex gap-1 overflow-x-auto no-scrollbar">
                    {(
                      [
                        ['motion', 'Movimiento'],
                        ['poses', 'Poses y Codos'],
                      ] as const
                    ).map(([id, lbl]) => {
                      const active = (mobileSubTab ?? 'motion') === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setMobileSubTab(id)}
                          className={`min-h-[34px] px-3 py-1 text-[11px] rounded-lg border whitespace-nowrap cursor-pointer ${
                            active
                              ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                )}

                {isMobileViewport && group.id === 'shadows' && shadowSlots.length > 1 && (
                  <div className="flex gap-1 overflow-x-auto no-scrollbar">
                    {shadowSlots.map((shSlot) => {
                      const active = (mobileSubTab ?? shadowSlots[0]) === shSlot;
                      const lbl =
                        shSlot === 'torsoShadow'
                          ? 'Pecho'
                          : shSlot === 'neckShadow'
                            ? 'Cuello'
                            : shSlot === 'foreheadShadow'
                              ? 'Frente'
                              : getSlotMeta(shSlot, customSlots, ang).label.split(' (')[0];
                      return (
                        <button
                          key={shSlot}
                          type="button"
                          onClick={() => setMobileSubTab(shSlot)}
                          className={`px-2.5 py-1 text-[11px] rounded-lg border whitespace-nowrap cursor-pointer ${
                            active
                              ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                              : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* UNIFIED NECK + SHIRT COLLAR CARD */}
                {group.id === 'neck' && neckHeadT ? (
                  <div className="space-y-3">
                    {/* Primary unified neck block */}
                    <div
                      className={`${
                        isMobileViewport && (mobileSubTab ?? 'neck') !== 'neck' ? 'hidden' : 'block'
                      } p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-md-primary">
                          Cuello ({studioAxis === 'yaw' ? 'Yaw' : 'Pitch'})
                        </span>
                        <span className="text-[10px] font-mono text-md-on-surface-variant">principal</span>
                      </div>
                      {filter.showHorizontal && (
                        <>
                          <GroupSlider
                            label="Desplazamiento cuello (ΔX)"
                            value={neckHeadT.dx}
                            min={-60}
                            max={60}
                            step={0.5}
                            unit="px"
                            onChange={(dx) => onUpdateNeckHeadTransform({ dx })}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'grp:neck:dx',
                                    label: 'Cuello (ΔX)',
                                    slot: 'neck',
                                    field: 'dx',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: neckHeadT.dx,
                                    min: -60,
                                    max: 60,
                                    unit: 'px',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (dx) => onUpdateNeckHeadTransform({ dx }),
                                  })
                                : undefined
                            }
                          />
                          <GroupSlider
                            label="Compresión / anchura (W%)"
                            value={neckHeadT.scaleX}
                            min={0.65}
                            max={1.35}
                            step={0.01}
                            unit="%"
                            displayValue={(neckHeadT.scaleX * 100).toFixed(0)}
                            onChange={(scaleX) => onUpdateNeckHeadTransform({ scaleX })}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'grp:neck:sx',
                                    label: 'Cuello (W%)',
                                    slot: 'neck',
                                    field: 'scaleX',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: neckHeadT.scaleX * 100,
                                    min: 0.65,
                                    max: 1.35,
                                    unit: '%',
                                    decimals: 0,
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (scaleX) => onUpdateNeckHeadTransform({ scaleX }),
                                  })
                                : undefined
                            }
                          />
                        </>
                      )}
                      {filter.showVertical && (
                        <>
                          <GroupSlider
                            label="Desplazamiento cuello (ΔY)"
                            value={neckHeadT.dy}
                            min={-60}
                            max={60}
                            step={0.5}
                            unit="px"
                            onChange={(dy) => onUpdateNeckHeadTransform({ dy })}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'grp:neck:dy',
                                    label: 'Cuello (ΔY)',
                                    slot: 'neck',
                                    field: 'dy',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: neckHeadT.dy,
                                    min: -60,
                                    max: 60,
                                    unit: 'px',
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (dy) => onUpdateNeckHeadTransform({ dy }),
                                  })
                                : undefined
                            }
                          />
                          <GroupSlider
                            label="Altura / escorzo (H%)"
                            value={neckHeadT.scaleY}
                            min={0.7}
                            max={1.3}
                            step={0.01}
                            unit="%"
                            displayValue={(neckHeadT.scaleY * 100).toFixed(0)}
                            onChange={(scaleY) => onUpdateNeckHeadTransform({ scaleY })}
                            comparison={
                              compareEnabled
                                ? buildSlotSliderComparison({
                                    id: 'grp:neck:sy',
                                    label: 'Cuello (H%)',
                                    slot: 'neck',
                                    field: 'scaleY',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: neckHeadT.scaleY * 100,
                                    min: 0.7,
                                    max: 1.3,
                                    unit: '%',
                                    decimals: 0,
                                    capabilities,
                                    bundle,
                                    onApplyRaw: (scaleY) => onUpdateNeckHeadTransform({ scaleY }),
                                  })
                                : undefined
                            }
                          />
                          {bodyPitchCerv && (
                            <GroupSlider
                              label="Inclinación cervical (°)"
                              value={bodyPitchCerv.rotation ?? 0}
                              min={-15}
                              max={15}
                              step={0.5}
                              unit="°"
                              onChange={(rotation) => onUpdateBodyPitchCervical(extreme, { rotation })}
                            />
                          )}
                        </>
                      )}
                    </div>

                    {/* Shirt collar (Front / Back) moved into Cuello */}
                    {onUpdateSlotTransform &&
                      (group.slots.includes('neckBody') || group.slots.includes('shirtBack')) && (
                        <div
                          className={`${
                            isMobileViewport && (mobileSubTab ?? 'neck') !== 'collar' ? 'hidden' : 'block'
                          } p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-md-on-surface">
                              Cuello de camisa (Front / Back)
                            </span>
                            <span className="text-[10px] text-md-on-surface-variant">
                              {studioAxis === 'pitch' ? 'comprimir / cubrir' : 'sigue clavículas'}
                            </span>
                          </div>
                          {(['neckBody', 'shirtBack'] as const)
                            .filter((s) => group.slots.includes(s))
                            .map((collarSlot) => {
                              const ct = readSlotTransformFromProfile(
                                profile,
                                ang,
                                studioAxis,
                                extreme,
                                collarSlot,
                                capabilities
                              );
                              const cLabel =
                                collarSlot === 'neckBody' ? 'Cuello frontal' : 'Cuello trasero';
                              return (
                                <div key={collarSlot} className="space-y-1.5 pt-1 first:pt-0 border-t border-md-outline-variant first:border-t-0">
                                  <span className="text-[10px] font-medium text-md-on-surface-variant block">
                                    {cLabel}
                                  </span>
                                  {filter.showHorizontal && (
                                    <>
                                      <GroupSlider
                                        label={`${cLabel} (ΔX)`}
                                        value={ct.dx}
                                        min={-60}
                                        max={60}
                                        step={0.5}
                                        unit="px"
                                        onChange={(dx) =>
                                          onUpdateSlotTransform(collarSlot, { dx, editedManually: true })
                                        }
                                        comparison={
                                          compareEnabled
                                            ? buildSlotSliderComparison({
                                                id: `grp:${collarSlot}:dx`,
                                                label: `${cLabel} (ΔX)`,
                                                slot: collarSlot,
                                                field: 'dx',
                                                activeAng: ang,
                                                refAng: referenceAng,
                                                studioAxis,
                                                extreme,
                                                profile,
                                                currentDisplayVal: ct.dx,
                                                min: -60,
                                                max: 60,
                                                unit: 'px',
                                                capabilities,
                                                bundle,
                                                onApplyRaw: (dx) =>
                                                  onUpdateSlotTransform(collarSlot, {
                                                    dx,
                                                    editedManually: true,
                                                  }),
                                              })
                                            : undefined
                                        }
                                      />
                                      <GroupSlider
                                        label={`${cLabel} (W%)`}
                                        value={ct.scaleX}
                                        min={0.65}
                                        max={1.35}
                                        step={0.01}
                                        unit="%"
                                        displayValue={(ct.scaleX * 100).toFixed(0)}
                                        onChange={(scaleX) =>
                                          onUpdateSlotTransform(collarSlot, { scaleX, editedManually: true })
                                        }
                                        comparison={
                                          compareEnabled
                                            ? buildSlotSliderComparison({
                                                id: `grp:${collarSlot}:sx`,
                                                label: `${cLabel} (W%)`,
                                                slot: collarSlot,
                                                field: 'scaleX',
                                                activeAng: ang,
                                                refAng: referenceAng,
                                                studioAxis,
                                                extreme,
                                                profile,
                                                currentDisplayVal: ct.scaleX * 100,
                                                min: 0.65,
                                                max: 1.35,
                                                unit: '%',
                                                decimals: 0,
                                                capabilities,
                                                bundle,
                                                onApplyRaw: (scaleX) =>
                                                  onUpdateSlotTransform(collarSlot, {
                                                    scaleX,
                                                    editedManually: true,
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
                                        label={`${cLabel} (ΔY)`}
                                        value={ct.dy}
                                        min={-60}
                                        max={60}
                                        step={0.5}
                                        unit="px"
                                        onChange={(dy) =>
                                          onUpdateSlotTransform(collarSlot, { dy, editedManually: true })
                                        }
                                        comparison={
                                          compareEnabled
                                            ? buildSlotSliderComparison({
                                                id: `grp:${collarSlot}:dy`,
                                                label: `${cLabel} (ΔY)`,
                                                slot: collarSlot,
                                                field: 'dy',
                                                activeAng: ang,
                                                refAng: referenceAng,
                                                studioAxis,
                                                extreme,
                                                profile,
                                                currentDisplayVal: ct.dy,
                                                min: -60,
                                                max: 60,
                                                unit: 'px',
                                                capabilities,
                                                bundle,
                                                onApplyRaw: (dy) =>
                                                  onUpdateSlotTransform(collarSlot, {
                                                    dy,
                                                    editedManually: true,
                                                  }),
                                              })
                                            : undefined
                                        }
                                      />
                                      <GroupSlider
                                        label={`${cLabel} (H%)`}
                                        value={ct.scaleY}
                                        min={0.65}
                                        max={1.3}
                                        step={0.01}
                                        unit="%"
                                        displayValue={(ct.scaleY * 100).toFixed(0)}
                                        onChange={(scaleY) =>
                                          onUpdateSlotTransform(collarSlot, { scaleY, editedManually: true })
                                        }
                                        comparison={
                                          compareEnabled
                                            ? buildSlotSliderComparison({
                                                id: `grp:${collarSlot}:sy`,
                                                label: `${cLabel} (H%)`,
                                                slot: collarSlot,
                                                field: 'scaleY',
                                                activeAng: ang,
                                                refAng: referenceAng,
                                                studioAxis,
                                                extreme,
                                                profile,
                                                currentDisplayVal: ct.scaleY * 100,
                                                min: 0.65,
                                                max: 1.3,
                                                unit: '%',
                                                decimals: 0,
                                                capabilities,
                                                bundle,
                                                onApplyRaw: (scaleY) =>
                                                  onUpdateSlotTransform(collarSlot, {
                                                    scaleY,
                                                    editedManually: true,
                                                  }),
                                              })
                                            : undefined
                                        }
                                      />
                                    </>
                                  )}
                                </div>
                              );
                            })}
                        </div>
                      )}

                    {/* Collapsible advanced dual-channel fine-tune (closed by default) */}
                    <div className="rounded-lg bg-md-surface-container border border-md-outline-variant overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowNeckFineTune((v) => !v)}
                        aria-expanded={showNeckFineTune}
                        className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5">
                          {showNeckFineTune ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          Ajuste fino canal Cuerpo (avanzado)
                        </span>
                        <span className="text-[10px] font-mono text-md-on-surface-variant">independiente</span>
                      </button>
                      {showNeckFineTune && (
                        <div className="px-2.5 pb-2.5 pt-1 border-t border-md-outline-variant space-y-2.5">
                          {studioAxis === 'yaw' && bodyYawNeck && (
                            <>
                              <GroupSlider
                                label="Seguimiento clavicular (ΔX)"
                                value={bodyYawNeck.dx ?? 0}
                                min={-35}
                                max={35}
                                step={0.5}
                                unit="px"
                                onChange={(dx) => onUpdateBodyYawNeck(extreme, { dx })}
                              />
                              <GroupSlider
                                label="Compresión cuello corporal (W%)"
                                value={bodyYawNeck.scaleX ?? 1}
                                min={0.75}
                                max={1.25}
                                step={0.01}
                                unit="%"
                                displayValue={((bodyYawNeck.scaleX ?? 1) * 100).toFixed(0)}
                                onChange={(scaleX) => onUpdateBodyYawNeck(extreme, { scaleX })}
                              />
                            </>
                          )}
                          {studioAxis === 'pitch' && bodyPitchCerv && (
                            <>
                              <GroupSlider
                                label="Subir / hundir cuello + cabeza (ΔY)"
                                value={bodyPitchCerv.dy ?? 0}
                                min={-60}
                                max={60}
                                step={0.5}
                                unit="px"
                                onChange={(dy) => onUpdateBodyPitchCervical(extreme, { dy })}
                              />
                              <GroupSlider
                                label="Acortamiento / exposición (H%)"
                                value={bodyPitchCerv.scaleY ?? 1}
                                min={0.7}
                                max={1.25}
                                step={0.01}
                                unit="%"
                                displayValue={((bodyPitchCerv.scaleY ?? 1) * 100).toFixed(0)}
                                onChange={(scaleY) => onUpdateBodyPitchCervical(extreme, { scaleY })}
                              />
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ) : group.id === 'shadows' && onUpdateSlotTransform ? (
                  /* SHADOWS: each shadow element edited separately without mode labels */
                  <div className="space-y-2.5">
                    {shadowSlots.map((shSlot) => {
                      const shT = readSlotTransformFromProfile(
                        profile,
                        ang,
                        studioAxis,
                        extreme,
                        shSlot,
                        capabilities
                      );
                      const shLabel =
                        shSlot === 'torsoShadow'
                          ? 'Sombra del pecho (Torso)'
                          : shSlot === 'neckShadow'
                            ? 'Sombra del cuello'
                            : shSlot === 'foreheadShadow'
                              ? 'Sombra de la frente'
                              : getSlotMeta(shSlot, customSlots, ang).label.split(' (')[0];
                      return (
                        <div
                          key={shSlot}
                          className={`${
                            isMobileViewport && (mobileSubTab ?? shadowSlots[0]) !== shSlot
                              ? 'hidden'
                              : 'block'
                          } p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2.5`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-md-on-surface truncate">
                              {shLabel}
                            </span>
                            <span className="text-[10px] font-mono text-md-on-surface-variant shrink-0">
                              independiente
                            </span>
                          </div>

                          {filter.showHorizontal && (
                            <>
                              <GroupSlider
                                label="Desplazamiento (ΔX)"
                                value={shT.dx}
                                min={-60}
                                max={60}
                                step={0.5}
                                unit="px"
                                onChange={(dx) =>
                                  onUpdateSlotTransform(shSlot, { dx, editedManually: true })
                                }
                                comparison={
                                  compareEnabled
                                    ? buildSlotSliderComparison({
                                        id: `grp:${shSlot}:dx`,
                                        label: `${shLabel} (ΔX)`,
                                        slot: shSlot,
                                        field: 'dx',
                                        activeAng: ang,
                                        refAng: referenceAng,
                                        studioAxis,
                                        extreme,
                                        profile,
                                        currentDisplayVal: shT.dx,
                                        min: -60,
                                        max: 60,
                                        unit: 'px',
                                        capabilities,
                                        bundle,
                                        onApplyRaw: (dx) =>
                                          onUpdateSlotTransform(shSlot, {
                                            dx,
                                            editedManually: true,
                                          }),
                                      })
                                    : undefined
                                }
                              />
                              <GroupSlider
                                label="Escala horizontal (W%)"
                                value={shT.scaleX}
                                min={0.65}
                                max={1.35}
                                step={0.01}
                                unit="%"
                                displayValue={(shT.scaleX * 100).toFixed(0)}
                                onChange={(scaleX) =>
                                  onUpdateSlotTransform(shSlot, { scaleX, editedManually: true })
                                }
                                comparison={
                                  compareEnabled
                                    ? buildSlotSliderComparison({
                                        id: `grp:${shSlot}:sx`,
                                        label: `${shLabel} (W%)`,
                                        slot: shSlot,
                                        field: 'scaleX',
                                        activeAng: ang,
                                        refAng: referenceAng,
                                        studioAxis,
                                        extreme,
                                        profile,
                                        currentDisplayVal: shT.scaleX * 100,
                                        min: 0.65,
                                        max: 1.35,
                                        unit: '%',
                                        decimals: 0,
                                        capabilities,
                                        bundle,
                                        onApplyRaw: (scaleX) =>
                                          onUpdateSlotTransform(shSlot, {
                                            scaleX,
                                            editedManually: true,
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
                                label="Desplazamiento (ΔY)"
                                value={shT.dy}
                                min={-60}
                                max={60}
                                step={0.5}
                                unit="px"
                                onChange={(dy) =>
                                  onUpdateSlotTransform(shSlot, { dy, editedManually: true })
                                }
                                comparison={
                                  compareEnabled
                                    ? buildSlotSliderComparison({
                                        id: `grp:${shSlot}:dy`,
                                        label: `${shLabel} (ΔY)`,
                                        slot: shSlot,
                                        field: 'dy',
                                        activeAng: ang,
                                        refAng: referenceAng,
                                        studioAxis,
                                        extreme,
                                        profile,
                                        currentDisplayVal: shT.dy,
                                        min: -60,
                                        max: 60,
                                        unit: 'px',
                                        capabilities,
                                        bundle,
                                        onApplyRaw: (dy) =>
                                          onUpdateSlotTransform(shSlot, {
                                            dy,
                                            editedManually: true,
                                          }),
                                      })
                                    : undefined
                                }
                              />
                              <GroupSlider
                                label="Escala vertical (H%)"
                                value={shT.scaleY}
                                min={0.7}
                                max={1.3}
                                step={0.01}
                                unit="%"
                                displayValue={(shT.scaleY * 100).toFixed(0)}
                                onChange={(scaleY) =>
                                  onUpdateSlotTransform(shSlot, { scaleY, editedManually: true })
                                }
                                comparison={
                                  compareEnabled
                                    ? buildSlotSliderComparison({
                                        id: `grp:${shSlot}:sy`,
                                        label: `${shLabel} (H%)`,
                                        slot: shSlot,
                                        field: 'scaleY',
                                        activeAng: ang,
                                        refAng: referenceAng,
                                        studioAxis,
                                        extreme,
                                        profile,
                                        currentDisplayVal: shT.scaleY * 100,
                                        min: 0.7,
                                        max: 1.3,
                                        unit: '%',
                                        decimals: 0,
                                        capabilities,
                                        bundle,
                                        onApplyRaw: (scaleY) =>
                                          onUpdateSlotTransform(shSlot, {
                                            scaleY,
                                            editedManually: true,
                                          }),
                                      })
                                    : undefined
                                }
                              />
                            </>
                          )}

                          {shSlot === 'neckShadow' && onUpdateShadowRigRules && (
                            <label className="flex items-center gap-2 pt-1.5 border-t border-md-outline-variant text-[11px] text-md-on-surface cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={resolveEffectiveShadowFollow(rigDefinition, expr)}
                                onChange={(e) =>
                                  onUpdateShadowRigRules({ neckShadowFollowHead: e.target.checked })
                                }
                                className="accent-md-primary w-3.5 h-3.5"
                              />
                              <span>Sombra del cuello sigue a la cabeza (todo el rig)</span>
                            </label>
                          )}

                          {shSlot === 'torsoShadow' && onUpdateShadowRigRules && (() => {
                            const effTsh = resolveEffectiveTorsoShadowOffsetX(rigDefinition, expr) ?? 0;
                            const hasManual = rigDefinition?.shadowRigRules?.torsoShadowOffsetX != null;
                            return (
                              <div className="space-y-1.5 pt-2 border-t border-md-outline-variant">
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="text-md-on-surface-variant">
                                    Sombra base del torso (X · todo el rig)
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="font-mono tabular-nums text-md-on-surface">
                                      {effTsh > 0 ? `+${effTsh}` : effTsh}px
                                      {!hasManual ? ' (auto)' : ''}
                                    </span>
                                    {hasManual && (
                                      <button
                                        type="button"
                                        onClick={() => onUpdateShadowRigRules({ torsoShadowOffsetX: null })}
                                        className="text-[10px] text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                                      >
                                        Auto
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <input
                                  type="range"
                                  min={-180}
                                  max={180}
                                  step={1}
                                  value={effTsh}
                                  onChange={(e) =>
                                    onUpdateShadowRigRules({ torsoShadowOffsetX: parseFloat(e.target.value) })
                                  }
                                  className="studio-slider"
                                />
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* STANDARD GROUP CONTROLS (STRICT AXIS FILTER) */
                  <div className="space-y-2.5">
                    <div
                      className={
                        isMobileViewport && group.id === 'arms' && (mobileSubTab ?? 'motion') !== 'motion'
                          ? 'hidden'
                          : 'space-y-2.5'
                      }
                    >
                    {filter.showHorizontal && (
                      <>
                        <GroupSlider
                          label={
                            group.id === 'arms'
                              ? 'Desplazamiento lateral conjunto (ΔX)'
                              : 'Recorrido horizontal (ΔX)'
                          }
                          value={summary.avgDisplacement}
                          min={-80}
                          max={80}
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
                                  id: `grp:${group.id}:dispX`,
                                  label: `${group.label} · Recorrido (ΔX)`,
                                  group,
                                  field: 'avgDisplacement',
                                  activeAng: ang,
                                  refAng: referenceAng,
                                  studioAxis,
                                  extreme,
                                  profile,
                                  currentDisplayVal: summary.avgDisplacement,
                                  min: -80,
                                  max: 80,
                                  unit: 'px',
                                  capabilities,
                                  onApplyVal: (refVal) =>
                                    onApplyGroupDelta(group, {
                                      dispDelta: refVal - summary.avgDisplacement,
                                    }),
                                })
                              : undefined
                          }
                        />

                        {group.id === 'arms' && (
                          <>
                            <GroupSlider
                              label="Avance vs. Retroceso brazos (X)"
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
                                      id: `grp:${group.id}:spreadX`,
                                      label: 'Brazos · Avance vs. Retroceso (X)',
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
                                      onApplyVal: (refVal) =>
                                        onApplyGroupDelta(group, {
                                          armDepthSpreadDelta: refVal - summary.armDepthSpread,
                                        }),
                                    })
                                  : undefined
                              }
                            />
                            {filter.showArmForeshorten && (
                              <div className="space-y-1">
                                <GroupSlider
                                  label="Escorzo relativo brazos (Izq ↔ Der)"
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
                                          id: `grp:${group.id}:foreshorten`,
                                          label: 'Brazos · Escorzo relativo',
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
                                          onApplyVal: (refVal) =>
                                            onApplyGroupDelta(group, {
                                              armForeshortenDelta: refVal - summary.armForeshorten,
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
                            )}
                          </>
                        )}

                        <GroupSlider
                          label="Compresión horizontal (W%)"
                          value={summary.avgScalePct}
                          min={65}
                          max={135}
                          step={0.5}
                          unit="%"
                          displayValue={summary.avgScalePct.toFixed(1)}
                          onChange={(nextPct) => {
                            const curFrac = Math.max(0.1, summary.avgScalePct / 100);
                            const nextFrac = Math.max(0.55, Math.min(1.45, nextPct / 100));
                            onApplyGroupDelta(group, { scaleFactor: nextFrac / curFrac });
                          }}
                          comparison={
                            compareEnabled
                              ? buildGroupSliderComparison({
                                  id: `grp:${group.id}:scaleX`,
                                  label: `${group.label} · Compresión (W%)`,
                                  group,
                                  field: 'avgScalePct',
                                  activeAng: ang,
                                  refAng: referenceAng,
                                  studioAxis,
                                  extreme,
                                  profile,
                                  currentDisplayVal: summary.avgScalePct,
                                  min: 65,
                                  max: 135,
                                  unit: '%',
                                  capabilities,
                                  onApplyVal: (refPct) => {
                                    const curFrac = Math.max(0.1, summary.avgScalePct / 100);
                                    const nextFrac = Math.max(0.55, Math.min(1.45, refPct / 100));
                                    onApplyGroupDelta(group, { scaleFactor: nextFrac / curFrac });
                                  },
                                })
                              : undefined
                          }
                        />

                        {filter.showParallaxX && group.hasParallax && (
                          <GroupSlider
                            label="Paralaje Front ↔ Mid ↔ Back (X)"
                            value={summary.parallaxPx}
                            min={-60}
                            max={60}
                            step={0.5}
                            unit="px"
                            onChange={(nextPx) =>
                              onApplyGroupDelta(group, {
                                parallaxDelta: nextPx - summary.parallaxPx,
                              })
                            }
                            comparison={
                              compareEnabled
                                ? buildGroupSliderComparison({
                                    id: `grp:${group.id}:parallaxX`,
                                    label: `${group.label} · Paralaje (X)`,
                                    group,
                                    field: 'parallaxPx',
                                    activeAng: ang,
                                    refAng: referenceAng,
                                    studioAxis,
                                    extreme,
                                    profile,
                                    currentDisplayVal: summary.parallaxPx,
                                    min: -60,
                                    max: 60,
                                    unit: 'px',
                                    capabilities,
                                    onApplyVal: (refPx) =>
                                      onApplyGroupDelta(group, {
                                        parallaxDelta: refPx - summary.parallaxPx,
                                      }),
                                  })
                                : undefined
                            }
                          />
                        )}
                      </>
                    )}

                    {filter.showVertical && (
                      <>
                        <GroupSlider
                          label={
                            group.id === 'arms'
                              ? 'Caída / subida hombros (ΔY)'
                              : 'Recorrido vertical (ΔY)'
                          }
                          value={summary.avgDisplacement}
                          min={-80}
                          max={80}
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
                                  id: `grp:${group.id}:dispY`,
                                  label: `${group.label} · Recorrido (ΔY)`,
                                  group,
                                  field: 'avgDisplacement',
                                  activeAng: ang,
                                  refAng: referenceAng,
                                  studioAxis,
                                  extreme,
                                  profile,
                                  currentDisplayVal: summary.avgDisplacement,
                                  min: -80,
                                  max: 80,
                                  unit: 'px',
                                  capabilities,
                                  onApplyVal: (refVal) =>
                                    onApplyGroupDelta(group, {
                                      dispDelta: refVal - summary.avgDisplacement,
                                    }),
                                })
                              : undefined
                          }
                        />

                        <GroupSlider
                          label={
                            group.id === 'headBase'
                              ? 'Escorzo vertical cabeza (H% · cuello)'
                              : 'Escorzo / compresión vertical (H%)'
                          }
                          value={summary.avgScalePct}
                          min={70}
                          max={130}
                          step={0.5}
                          unit="%"
                          displayValue={summary.avgScalePct.toFixed(1)}
                          onChange={(nextPct) => {
                            const curFrac = Math.max(0.1, summary.avgScalePct / 100);
                            const nextFrac = Math.max(0.65, Math.min(1.35, nextPct / 100));
                            onApplyGroupDelta(group, {
                              scaleFactor: nextFrac / curFrac,
                              ...(group.id === 'headBase'
                                ? { propagateHeadChildren }
                                : {}),
                            });
                          }}
                          comparison={
                            compareEnabled
                              ? buildGroupSliderComparison({
                                  id: `grp:${group.id}:scaleY`,
                                  label: `${group.label} · Escorzo (H%)`,
                                  group,
                                  field: 'avgScalePct',
                                  activeAng: ang,
                                  refAng: referenceAng,
                                  studioAxis,
                                  extreme,
                                  profile,
                                  currentDisplayVal: summary.avgScalePct,
                                  min: 70,
                                  max: 130,
                                  unit: '%',
                                  capabilities,
                                  onApplyVal: (refPct) => {
                                    const curFrac = Math.max(0.1, summary.avgScalePct / 100);
                                    const nextFrac = Math.max(0.65, Math.min(1.35, refPct / 100));
                                    onApplyGroupDelta(group, {
                                      scaleFactor: nextFrac / curFrac,
                                      ...(group.id === 'headBase'
                                        ? { propagateHeadChildren }
                                        : {}),
                                    });
                                  },
                                })
                              : undefined
                          }
                        />
                        {group.id === 'headBase' && (
                          <div className="space-y-1 -mt-1">
                            {bundle?.rigDefinition?.hierarchyCompensation !== 'additive_from_bind' && (
                              <label className="flex items-center gap-1.5 text-[11px] text-md-on-surface cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={propagateHeadChildren}
                                  onChange={(e) => setPropagateHeadChildren(e.target.checked)}
                                  className="accent-md-primary w-3.5 h-3.5"
                                />
                                <span>Aplicar también a piezas hijas (cabello, rostro, orejas)</span>
                              </label>
                            )}
                            <p className="text-[10px] text-md-on-surface-variant leading-snug">
                              {bundle?.rigDefinition?.hierarchyCompensation === 'additive_from_bind'
                                ? 'Actúa sobre Cabeza base con pivote en el cuello; cabello, rostro y orejas lo heredan automáticamente.'
                                : propagateHeadChildren
                                  ? 'Actualiza Cabeza base (pivote cuello) y propaga el escorzo real a sus hijas conservando sus ajustes individuales.'
                                  : 'Solo modifica Cabeza base (pivote cuello) sin tocar sus piezas hijas.'}
                            </p>
                          </div>
                        )}

                        {group.id === 'arms' && filter.showArmFollowRot && (
                          <GroupSlider
                            label="Follow-through hombros (°)"
                            value={summary.armAvgRotDeg}
                            min={-20}
                            max={20}
                            step={0.2}
                            unit="°"
                            onChange={(nextRot) =>
                              onApplyGroupDelta(group, {
                                armFollowRotDelta: nextRot - summary.armAvgRotDeg,
                              })
                            }
                            comparison={
                              compareEnabled
                                ? buildGroupSliderComparison({
                                    id: `grp:${group.id}:rot`,
                                    label: 'Brazos · Follow-through (°)',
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
                                    onApplyVal: (refRot) =>
                                      onApplyGroupDelta(group, {
                                        armFollowRotDelta: refRot - summary.armAvgRotDeg,
                                      }),
                                  })
                                : undefined
                            }
                          />
                        )}

                        {group.id === 'arms' && studioAxis === 'pitch' && onUpdateBodyPitchForearmOverlap && (() => {
                          const isBackView = ang === 'back34' || ang === 'back0';
                          const pfx =
                            ang === 'fr'
                              ? 'Frt'
                              : ang === 'q3'
                                ? 'Aren'
                                : ang === 'profile'
                                  ? 'Prof'
                                  : ang === 'back34'
                                    ? 'Back34'
                                    : 'Back0';
                          const canCoverSide = (side: 'Right' | 'Left', code: string) => {
                            if (!bundle || !expr) return false;
                            const res = resolveArmLayerPaths(bundle, side, code, ang);
                            if (!res.isSplit) return false;
                            const hasOwnBehind =
                              res.pass === 'Behind' &&
                              res.paths.some((p) => bundle.nodes[`${pfx}/${p}`]?.provenance === 'own');
                            const armPoseInfo = (
                              side === 'Right'
                                ? bundle.capabilities.armPosesRight
                                : bundle.capabilities.armPosesLeft
                            ).find((p) => p.id === code);
                            const rule = resolveArmEffectiveRule(
                              bundle.rigDefinition,
                              ang,
                              code,
                              res.forearmPath,
                              res.pass,
                              isBackView,
                              hasOwnBehind,
                              res.upperArmPath,
                              side,
                              armPoseInfo?.label
                            );
                            const link = resolveForearmLinkRule(
                              bundle.rigDefinition,
                              ang,
                              extractForearmRuleKey(res.forearmPath, code),
                              res.upperArmPath,
                              {
                                side,
                                armPoseId: code,
                                forearmPath: res.forearmPath,
                                label: armPoseInfo?.label,
                              }
                            );
                            const order = link.elbowOrder || rule.resolvedElbowOrder;
                            return order === 'upper_over_forearm';
                          };
                          const canCoverRight = expr ? canCoverSide('Right', expr.armR) : false;
                          const canCoverLeft = expr ? canCoverSide('Left', expr.armL) : false;
                          const overlapRec = getBodyPitchKeys(profile, ang).forearmPitchOverlap?.[extreme];
                          const avgOverlap =
                            canCoverRight && canCoverLeft
                              ? ((overlapRec?.right ?? 0) + (overlapRec?.left ?? 0)) * 0.5
                              : canCoverRight
                                ? overlapRec?.right ?? 0
                                : overlapRec?.left ?? 0;
                          const targetSide: 'right' | 'left' | 'both' =
                            canCoverRight && canCoverLeft ? 'both' : canCoverRight ? 'right' : 'left';
                          return (
                            <div className="pt-1.5 border-t border-md-outline-variant space-y-1">
                              {canCoverRight || canCoverLeft ? (
                                <>
                                  <GroupSlider
                                    label="Cobertura superior ↔ antebrazo (ΔY)"
                                    value={avgOverlap}
                                    min={-40}
                                    max={40}
                                    step={0.5}
                                    unit="px"
                                    onChange={(val) =>
                                      onUpdateBodyPitchForearmOverlap(extreme, targetSide, val)
                                    }
                                  />
                                  <p className="text-[10px] text-md-on-surface-variant">
                                    Negativo mete el antebrazo bajo el brazo superior (
                                    {targetSide === 'both'
                                      ? 'ambos brazos'
                                      : targetSide === 'right'
                                        ? 'brazo der.'
                                        : 'brazo izq.'}
                                    ).
                                  </p>
                                </>
                              ) : (
                                <p className="text-[10px] text-md-on-surface-variant leading-snug">
                                  Cobertura superior ↔ antebrazo no aplica en las poses actuales (antebrazo al frente o brazo unido).
                                </p>
                              )}
                            </div>
                          );
                        })()}

                        {filter.showParallaxY && group.hasParallax && (
                          <GroupSlider
                            label="Paralaje Front ↔ Mid ↔ Back (Y)"
                            value={summary.parallaxPx}
                            min={-60}
                            max={60}
                            step={0.5}
                            unit="px"
                            onChange={(nextPx) =>
                              onApplyGroupDelta(group, {
                                parallaxDelta: nextPx - summary.parallaxPx,
                              })
                            }
                          />
                        )}
                      </>
                    )}

                    {/* Independent Legs foreshortening sub-block inside Cuerpo */}
                    {group.id === 'body' && group.slots.includes('legs') && onUpdateSlotTransform && (
                      <div className="p-2.5 rounded-lg bg-md-surface-container border border-md-outline-variant space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-md-on-surface">Piernas</span>
                          <span className="text-[10px] text-md-on-surface-variant">
                            {filter.showHorizontal ? 'escorzo independiente' : 'fijas en el suelo'}
                          </span>
                        </div>
                        {filter.showHorizontal ? (() => {
                          const legsT = readSlotTransformFromProfile(
                            profile,
                            ang,
                            studioAxis,
                            extreme,
                            'legs',
                            capabilities
                          );
                          return (
                            <>
                              <GroupSlider
                                label="Desplazamiento piernas (ΔX)"
                                value={legsT.dx}
                                min={-80}
                                max={80}
                                step={0.5}
                                unit="px"
                                onChange={(dx) =>
                                  onUpdateSlotTransform('legs', { dx, editedManually: true })
                                }
                              />
                              <GroupSlider
                                label="Compresión horizontal piernas (W%)"
                                value={legsT.scaleX}
                                min={0.65}
                                max={1.35}
                                step={0.005}
                                unit="%"
                                displayValue={(legsT.scaleX * 100).toFixed(1)}
                                onChange={(scaleX) =>
                                  onUpdateSlotTransform('legs', { scaleX, editedManually: true })
                                }
                              />
                            </>
                          );
                        })() : (
                          <p className="text-[10px] text-md-on-surface-variant">
                            Las piernas permanecen ancladas durante la inclinación vertical (Pitch).
                          </p>
                        )}
                      </div>
                    )}

                    {/* Legs selector inside Cuerpo card */}
                    {group.id === 'body' && expr && onChangeExpr && (
                      <div className="space-y-1.5 pt-1 border-t border-md-outline-variant">
                        <span className="text-[11px] text-md-on-surface-variant block">Vista de Piernas</span>
                        <div className="flex flex-wrap gap-1 p-1 bg-md-surface-container border border-md-outline-variant rounded-lg">
                          {(
                            [
                              { id: 'auto' as const, lbl: 'Auto', show: true },
                              { id: 'front' as const, lbl: 'Frontal', show: true },
                              { id: 'q3' as const, lbl: '3/4', show: true },
                              { id: 'side' as const, lbl: 'Perfil', show: Boolean(capabilities?.hasLegsSide) },
                              {
                                id: 'back34' as const,
                                lbl: 'Esp. 3/4',
                                show: Boolean(
                                  bundle?.nodes['Body/Legs-Back-3Q'] ||
                                    bundle?.nodes['Back34/Body/Legs-Back-3Q']
                                ),
                              },
                              {
                                id: 'back0' as const,
                                lbl: 'Esp. 0',
                                show: Boolean(
                                  bundle?.nodes['Body/Legs-Back-0'] ||
                                    bundle?.nodes['Back0/Body/Legs-Back-0']
                                ),
                              },
                            ] as const
                          )
                            .filter((o) => o.show)
                            .map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => onChangeExpr({ legsMode: opt.id })}
                                className={`flex-1 min-w-[48px] py-1 px-1.5 text-[11px] rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                                  expr.legsMode === opt.id
                                    ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                                    : 'text-md-on-surface-variant hover:text-md-on-surface'
                                }`}
                              >
                                {opt.lbl}
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                    </div>

                    {/* Structural facial rig rules inside Rostro */}
                    {group.id === 'face' && onUpdateFacialRigRules && (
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
                          <span>Recortar pupilas dentro de la esclerótica</span>
                        </label>
                      </div>
                    )}

                    {/* All-poses Arm Calibration inside Brazos (on Mobile toggled by sub-tab 'poses', on Desktop visible) */}
                    {group.id === 'arms' && onUpdateArmConfig && (
                      <div
                        className={
                          isMobileViewport && (mobileSubTab ?? 'motion') !== 'poses'
                            ? 'hidden'
                            : 'block'
                        }
                      >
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
                      </div>
                    )}
                  </div>
                )}

                {/* Piece-by-piece drill-down chips & actions (collapsed behind ⋯ on mobile) */}
                <div
                  className={`${
                    isMobileViewport && !mobileShowActions ? 'hidden' : 'block'
                  } pt-2 border-t border-md-outline-variant space-y-2`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] text-md-on-surface-variant">
                      <span className="flex items-center gap-1">
                        <SlidersHorizontal className="w-3 h-3" />
                        Ajustar pieza individual
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {group.slots.map((slotId) => {
                        const chipLabel = getSlotMeta(slotId, customSlots, ang).label.split(' (')[0];
                        return (
                          <button
                            key={slotId}
                            type="button"
                            onClick={() => onEnterPieceMode(slotId)}
                            title={`Abrir calibración individual de «${chipLabel}»`}
                            className="min-h-[38px] lg:min-h-[30px] px-2.5 lg:px-2 py-1 lg:py-0.5 text-[11px] rounded-lg border border-md-outline-variant bg-md-surface-container hover:border-md-primary/50 hover:bg-md-secondary-container text-md-on-surface hover:text-md-on-secondary-container cursor-pointer transition-colors"
                          >
                            {chipLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mirror & Reset row for this group */}
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onMirrorGroup(group, extreme)}
                      className="min-h-[36px] flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded-lg border border-cyan-600/35 dark:border-cyan-500/35 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-900 dark:text-cyan-100 cursor-pointer transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-300 shrink-0" />
                      <span>Simetrizar a {extreme === 'plus1' ? '−1' : '+1'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetGroup(group)}
                      className="min-h-[36px] flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded-lg border border-md-outline-variant bg-md-surface-high hover:bg-md-surface-highest text-md-on-surface cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-md-on-surface-variant shrink-0" />
                      <span>Restablecer</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        );
      })}

      {/* Material 3 Bottom Navigation Bar for Groups in Extremes (< lg) */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-md-outline-variant bg-md-surface-container/95 backdrop-blur-md pb-safe">
        <div className="flex items-center justify-between gap-1 px-1.5 h-14 overflow-x-auto no-scrollbar">
          {groups.map((g) => {
            const selected = resolvedMobileGroupId === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setMobileGroupId(g.id);
                  setMobileShowHelp(false);
                  setMobileShowActions(false);
                  setMobileSubTab(null);
                }}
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
