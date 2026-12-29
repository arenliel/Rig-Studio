import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Copy,
  Info,
  RotateCcw,
  Shirt,
  SlidersHorizontal,
  Smile,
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
import { InfoTip } from './InfoTip';
import { M3SegmentedBar, M3SliderTrack, M3Switch } from './M3Controls';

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
  getEarDepthPlaneSlots,
  getFaceDepthPlaneSlots,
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
  infoTip?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  neutralValue?: number;
  defaultValue?: number;
  displayValue?: string;
  onChange: (nextVal: number) => void;
  comparison?: SliderComparisonConfig;
}

function GroupSlider({
  label,
  infoTip,
  value,
  min,
  max,
  step,
  unit,
  neutralValue,
  defaultValue,
  displayValue,
  onChange,
  comparison,
}: GroupSliderProps) {
  const { compareEnabled, activeComparison, reportComparison, scheduleClearComparison } =
    useReferenceCompare();
  const clamped = Math.max(min, Math.min(max, value));
  const isActive = Boolean(comparison && activeComparison?.id === comparison.id);
  const showCompare = Boolean(compareEnabled && comparison);

  const inferredNeutral =
    neutralValue !== undefined
      ? neutralValue
      : unit === '%' && min <= 1 && max >= 1
        ? 1
        : min < 0 && max > 0
          ? 0
          : min;
  const resetTarget = defaultValue ?? inferredNeutral;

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

  const formattedNumber =
    displayValue !== undefined ? displayValue : value.toFixed(step >= 1 ? 0 : 1);

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div
          className="flex items-center gap-1 min-w-0"
          onDoubleClick={() => onChange(resetTarget)}
          title="Doble clic para restablecer"
        >
          <span className="text-md-on-surface-variant leading-snug truncate">{label}</span>
          {infoTip && <InfoTip title={label} text={infoTip} />}
        </div>
        <button
          type="button"
          onDoubleClick={() => onChange(resetTarget)}
          title="Doble clic para restablecer a valor neutro"
          className="px-2 py-0.5 text-right font-mono tabular-nums text-[11px] bg-md-surface-container-high/85 hover:bg-md-surface-highest rounded-lg text-md-on-surface min-w-[58px] shrink-0 transition-colors cursor-default"
        >
          {formattedNumber}
          {unit ? ` ${unit}` : ''}
        </button>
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

      <M3SliderTrack
        value={clamped}
        min={min}
        max={max}
        step={step}
        neutralValue={inferredNeutral}
        defaultValue={resetTarget}
        ariaLabel={label}
        onPointerDown={() => emitComparison(true)}
        onFocus={() => emitComparison(true)}
        onPointerUp={() => comparison && scheduleClearComparison(comparison.id)}
        onPointerCancel={() => comparison && scheduleClearComparison(comparison.id)}
        onBlur={() => comparison && scheduleClearComparison(comparison.id)}
        onChange={(nextVal) => {
          emitComparison(true);
          onChange(nextVal);
        }}
      >
        {showCompare && comparison && comparison.comparable && (
          <RefGhostTick
            fraction={comparison.refTickFraction}
            active={isActive}
            title={`${HEAD_ANGLE_LABELS[comparison.refAng]}: ${refFormatted}`}
          />
        )}
      </M3SliderTrack>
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
      ? 'En Frontal ambos brazos quedan en reposo detrás del torso.'
      : ang === 'q3'
        ? 'En 3/4 el brazo cercano descansa sobre el torso y el lejano detrás.'
        : ang === 'back34'
          ? 'En 3/4 Trasera el brazo lejano queda sobre el torso y el cercano detrás.'
          : 'En Perfil los brazos mantienen la postura de reposo lateral.';

  // =========================================================================
  // POSE 0 VIEW (Structural setup, pivots, arm calibration, rules)
  // =========================================================================
  if (extreme === 'zero') {
    return (
      <div className="space-y-3.5 pb-20 lg:pb-0">
        <div className="px-3 py-2.5 rounded-2xl bg-md-tertiary-container/55 text-md-on-tertiary-container flex items-start gap-2.5 text-xs leading-relaxed">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-md-tertiary" />
          <span>
            Pose base (0) en <strong className="font-semibold">{HEAD_ANGLE_LABELS[ang]}</strong>. Ajusta reglas y pivotes aquí, o cambia a <strong className="font-mono">−1</strong> / <strong className="font-mono">+1</strong> arriba para calibrar giros.
          </span>
        </div>

        <div className="space-y-3">
          {groups.map((g) => (
            <section
              key={g.id}
              className={`${
                isMobileViewport && resolvedMobileGroupId !== g.id ? 'hidden' : 'block'
              } p-3.5 rounded-2xl bg-md-surface-lowest border border-md-outline-variant/45 md-elevation-1 space-y-3`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-full bg-md-primary-container/70 text-md-on-primary-container inline-flex items-center justify-center shrink-0">
                    {getGroupIcon(g.id)}
                  </span>
                  <span className="text-xs font-display font-semibold text-md-on-surface truncate">
                    {g.label}
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-md-on-surface-variant shrink-0">
                  {g.slots.length} piezas
                </span>
              </div>

              {/* Head & Face Pose 0 rules */}
              {g.id === 'headFace' && onUpdateFacialRigRules && (
                <div className="p-3 rounded-xl bg-md-surface-low space-y-3">
                  <span className="text-xs font-medium text-md-on-surface block">
                    Reglas del rostro
                  </span>
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-md-on-surface-variant block">
                      Pivote de cejas
                    </span>
                    <M3SegmentedBar
                      size="sm"
                      value={resolveEffectiveBrowPivot(rigDefinition, expr)}
                      onChange={(pv) => onUpdateFacialRigRules({ browPivot: pv })}
                      options={[
                        { id: 'center', label: 'Centro', activeTone: 'primary' },
                        { id: 'inner', label: 'Interno', activeTone: 'primary' },
                      ]}
                    />
                  </div>
                  <M3Switch
                    id="ug-clip-pupils"
                    checked={resolveEffectiveClipPupils(rigDefinition, expr)}
                    onChange={(clipPupils) => onUpdateFacialRigRules({ clipPupils })}
                    label="Recortar pupilas dentro del ojo"
                  />
                </div>
              )}

              {/* Neck & Collar Pose 0 rules */}
              {g.id === 'neckCollar' && onUpdateShadowRigRules && (
                <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                  <span className="text-xs font-medium text-md-on-surface block">
                    Sombra del cuello
                  </span>
                  <M3Switch
                    id="ug-neck-shadow-follow"
                    checked={resolveEffectiveShadowFollow(rigDefinition, expr)}
                    onChange={(neckShadowFollowHead) =>
                      onUpdateShadowRigRules({ neckShadowFollowHead })
                    }
                    label="Seguir giro de la cabeza"
                  />
                </div>
              )}

              {/* Body & Legs Pose 0 rules */}
              {g.id === 'bodyLegs' && onUpdateShadowRigRules && (
                <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-md-on-surface">
                      Sombra del torso
                    </span>
                    {rigDefinition?.shadowRigRules?.torsoShadowOffsetXByView?.[ang] != null ? (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateShadowRigRules({
                            torsoShadowOffsetXByView: { [ang]: null },
                          })
                        }
                        className="text-[11px] font-medium text-md-primary hover:underline cursor-pointer"
                      >
                        Restaurar auto
                      </button>
                    ) : (
                      <span className="text-[11px] text-md-on-surface-variant">Automático</span>
                    )}
                  </div>
                  {(() => {
                    const effTsh = resolveEffectiveTorsoShadowOffsetX(rigDefinition, expr, ang);
                    return (
                      <GroupSlider
                        label="Posición X de sombra"
                        value={effTsh ?? 0}
                        min={-50}
                        max={50}
                        step={1}
                        unit="px"
                        onChange={(val) =>
                          onUpdateShadowRigRules({
                            torsoShadowOffsetXByView: {
                              [ang]: val,
                            },
                          })
                        }
                      />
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

              {/* Piece jumps */}
              <div className="pt-1">
                <span className="text-[11px] text-md-on-surface-variant block mb-1.5">
                  Editar por pieza
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {g.slots.map((slotId) => {
                    const lbl = getSlotMeta(slotId, customSlots, ang).label.split(' (')[0];
                    return (
                      <button
                        key={slotId}
                        type="button"
                        onClick={() => onEnterPieceMode(slotId)}
                        className="md-state-layer min-h-[30px] px-2.5 py-1 text-[11px] font-medium rounded-full bg-md-surface-container hover:bg-md-secondary-container text-md-on-surface hover:text-md-on-secondary-container cursor-pointer"
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          ))}
        </div>

        {/* Material 3 Bottom Navigation Bar in Pose 0 (< lg) */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-md-outline-variant/60 bg-md-surface-container/95 backdrop-blur-md md-elevation-3 pb-safe">
          <div className="flex items-center justify-between gap-1 px-1.5 h-15 overflow-x-auto no-scrollbar">
            {groups.map((g) => {
              const selected = resolvedMobileGroupId === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setMobileGroupId(g.id)}
                  className={`min-w-[54px] min-h-[48px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[11px] transition-colors cursor-pointer shrink-0 ${
                    selected ? 'text-md-on-surface font-semibold' : 'text-md-on-surface-variant'
                  }`}
                >
                  <span
                    className={`px-3.5 py-0.5 rounded-full transition-colors ${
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
  const isSymmetricViewYaw = studioAxis === 'yaw' && (ang === 'fr' || ang === 'back0');
  const canMirror = true;
  const mirrorTooltip = isSymmetricViewYaw
    ? `Espejar este bloque a ${oppExtreme === 'plus1' ? '+1' : '−1'}`
    : studioAxis === 'yaw'
      ? `Invertir giro hacia ${oppExtreme === 'plus1' ? '+1' : '−1'}`
      : `Invertir inclinación hacia ${oppExtreme === 'plus1' ? '+1' : '−1'}`;

  return (
    <div className="space-y-3.5 pb-20 lg:pb-0">
      <div className="hidden lg:flex items-center justify-between gap-2 px-1 text-[11px] text-md-on-surface-variant">
        <span>
          {studioAxis === 'yaw'
            ? `Extremo Horizontal (${extremeTag})`
            : `Extremo Vertical (${extremeTag})`}
        </span>
        <span>Guardado automático</span>
      </div>

      {groups.map((group) => {
        const isMobileSelected = resolvedMobileGroupId === group.id;
        const isOpen = isMobileViewport
          ? isMobileSelected
          : (expandedGroups[group.id] ?? true);
        const summary = computeGroupSummary(group, profile, ang, studioAxis, extreme, capabilities);
        const slotSet = new Set<RigSlotId>(group.slots);
        const hasAny = (...ids: RigSlotId[]) => ids.some((id) => slotSet.has(id));
        const avgField = (ids: RigSlotId[], field: 'dx' | 'dy' | 'rotation' | 'scaleX' | 'scaleY') => {
          const present = ids.filter((id) => slotSet.has(id));
          if (present.length === 0) return field === 'scaleX' || field === 'scaleY' ? 1 : 0;
          const sum = present.reduce(
            (acc, id) => acc + (readSlotTransformFromProfile(profile, ang, studioAxis, extreme, id, capabilities)[field] ?? 0),
            0
          );
          return round2(sum / present.length);
        };

        // 1. Head & Face
        const hasHeadBase = hasAny('headBase');
        const hairFrontIds: RigSlotId[] = ['frontHair', 'sideHairRight', 'sideHairLeft'];
        const hasHair = hasAny('frontHair', 'middleLock', 'sideHairRight', 'sideHairLeft', 'backHair');
        const hasHairParallax = hasAny(...hairFrontIds) && hasAny('backHair');

        const sideHairIds: RigSlotId[] = ['sideHairRight', 'sideHairLeft'];
        const hasSideHairPair = hasAny('sideHairRight') && hasAny('sideHairLeft');
        const sideHairRT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'sideHairRight', capabilities);
        const sideHairLT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'sideHairLeft', capabilities);
        const sideHairRecedingRight = ang === 'fr' || ang === 'back0' ? extreme === 'minus1' : true;
        const sideHairParallax = hasSideHairPair
          ? round2(
              sideHairRecedingRight
                ? sideHairLT.dx - sideHairRT.dx
                : sideHairRT.dx - sideHairLT.dx
            )
          : 0;
        const sideHairAvgDx = avgField(sideHairIds, 'dx');
        const sideHairAvgDy = avgField(sideHairIds, 'dy');
        const sideHairForeshorten = hasSideHairPair ? round2(sideHairRT.scaleX - sideHairLT.scaleX) : 0;
        const sideHairRotVal =
          ang === 'fr' || ang === 'back0'
            ? round2((sideHairLT.rotation - sideHairRT.rotation) * 0.5)
            : avgField(sideHairIds, 'rotation');

        const earIds: RigSlotId[] = ['farEar', 'nearEar'];
        const hasEars = hasAny(...earIds);
        const hasEarPair = hasAny('farEar') && hasAny('nearEar');
        const earPlanes = getEarDepthPlaneSlots(ang, studioAxis, extreme);
        const hasEarParallax =
          studioAxis === 'yaw' &&
          earPlanes.front.some((s) => slotSet.has(s)) &&
          earPlanes.back.some((s) => slotSet.has(s));
        const earParallax = hasEarParallax
          ? round2(avgField(earPlanes.front, 'dx') - avgField(earPlanes.back, 'dx'))
          : 0;
        const earFarT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'farEar', capabilities);
        const earNearT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'nearEar', capabilities);
        const earForeshorten = hasEarPair ? round2(earFarT.scaleX - earNearT.scaleX) : 0;
        const earAvgDx = avgField(earIds, 'dx');
        const earAvgDy = avgField(earIds, 'dy');
        const earAvgRot =
          ang === 'fr' || ang === 'back0'
            ? round2((earNearT.rotation - earFarT.rotation) * 0.5)
            : avgField(earIds, 'rotation');

        const faceSlotIds: RigSlotId[] = [
          'faceGroup',
          'farEye',
          'nearEye',
          'farBrow',
          'nearBrow',
          'nose',
          'mole',
          'faceHair',
        ];
        const hasFace = hasAny(...faceSlotIds);
        const facePlanes = getFaceDepthPlaneSlots(ang, studioAxis, extreme);
        const faceFrontPresent = facePlanes.front.filter((s) => slotSet.has(s));
        const faceBackPresent = facePlanes.back.filter((s) => slotSet.has(s));
        const hasFaceParallax = faceFrontPresent.length > 0 && faceBackPresent.length > 0;
        const hasForeheadShadow = hasAny('foreheadShadow');

        const headBaseT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'headBase', capabilities);
        const frontHairT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'frontHair', capabilities);
        const backHairT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'backHair', capabilities);
        const hairParallax = round2(
          studioAxis === 'yaw' ? frontHairT.dx - backHairT.dx : frontHairT.dy - backHairT.dy
        );

        const faceT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'faceGroup', capabilities);
        const faceParallax = hasFaceParallax
          ? round2(
              avgField(faceFrontPresent, studioAxis === 'yaw' ? 'dx' : 'dy') -
                avgField(faceBackPresent, studioAxis === 'yaw' ? 'dx' : 'dy')
            )
          : 0;
        const faceParallaxHint =
          studioAxis === 'pitch'
            ? 'Nariz al frente, boca intermedia y ojos/cejas más atrás al inclinar.'
            : ang === 'fr' || ang === 'back0'
              ? extreme === 'minus1'
                ? 'El ojo y ceja del lado izquierdo retroceden detrás de la nariz.'
                : 'El ojo y ceja del lado derecho retroceden detrás de la nariz.'
              : 'El ojo y ceja lejanos retroceden detrás de la nariz.';
        const shForeheadT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'foreheadShadow', capabilities);

        // 2. Neck & Collar
        const hasNeck = hasAny('neck');
        const collarIds: RigSlotId[] = ['neckBody', 'shirtBack'];
        const hasCollar = hasAny(...collarIds);
        const hasCollarParallax = hasAny('neckBody') && hasAny('shirtBack');
        const hasNeckShadow = hasAny('neckShadow');

        const neckT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'neck', capabilities);
        const frontCollarT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'neckBody', capabilities);
        const backCollarT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'shirtBack', capabilities);
        const collarParallax = hasCollarParallax
          ? round2(
              studioAxis === 'yaw' ? frontCollarT.dx - backCollarT.dx : frontCollarT.dy - backCollarT.dy
            )
          : 0;
        const collarAvgDx = avgField(collarIds, 'dx');
        const collarAvgDy = avgField(collarIds, 'dy');
        const collarAvgSX = avgField(collarIds, 'scaleX');
        const collarAvgSY = avgField(collarIds, 'scaleY');
        const collarAvgRot = avgField(collarIds, 'rotation');
        const shNeckT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'neckShadow', capabilities);
        const bodyYawNeck =
          studioAxis === 'yaw'
            ? getBodyPoseKeys(profile, ang).bodyNeckAdjust?.[extreme] || {}
            : null;
        const bodyPitchCerv =
          studioAxis === 'pitch'
            ? getBodyPitchKeys(profile, ang).cervicalAdjust?.[extreme] || {}
            : null;
        const showBodyYawNeckRot =
          Boolean(bodyYawNeck && onUpdateBodyYawNeck) &&
          Math.abs(bodyYawNeck?.rotation ?? 0) > 0.01;

        // 3. Body & Legs
        const hasTorso = hasAny('torso');
        const hasCloak = hasAny('cloak');
        const hasCloakParallax = hasTorso && hasCloak;
        const separateLegIds: RigSlotId[] = ['legRight', 'legLeft'];
        const hasSeparateLegs = hasAny(...separateLegIds);
        const hasSeparateLegPair = hasAny('legRight') && hasAny('legLeft');
        const hasLegs = !hasSeparateLegs && hasAny('legs');
        const hasTorsoShadow = hasAny('torsoShadow');

        const torsoT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'torso', capabilities);
        const cloakT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'cloak', capabilities);
        const cloakParallax = hasCloakParallax
          ? round2(studioAxis === 'yaw' ? torsoT.dx - cloakT.dx : torsoT.dy - cloakT.dy)
          : 0;
        const legsT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'legs', capabilities);
        const legRightT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'legRight', capabilities);
        const legLeftT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'legLeft', capabilities);
        const legRecedingRight = ang === 'fr' || ang === 'back0' ? extreme === 'minus1' : true;
        const legParallax = hasSeparateLegPair
          ? round2(legRecedingRight ? legLeftT.dx - legRightT.dx : legRightT.dx - legLeftT.dx)
          : 0;
        const legAvgDx = avgField(separateLegIds, 'dx');
        const legForeshorten = hasSeparateLegPair ? round2(legRightT.scaleX - legLeftT.scaleX) : 0;
        const shTorsoT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'torsoShadow', capabilities);

        // 4. Arms
        const armRT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'armRight', capabilities);
        const armLT = readSlotTransformFromProfile(profile, ang, studioAxis, extreme, 'armLeft', capabilities);
        const armAvgDx = round2((armRT.dx + armLT.dx) * 0.5);

        const formatSignedPct = (ratio: number) => {
          const pct = Math.round(ratio * 100);
          return pct > 0 ? `+${pct}` : `${pct}`;
        };

        return (
          <section
            key={group.id}
            className={`${
              isMobileViewport && !isMobileSelected ? 'hidden' : 'block'
            } rounded-2xl bg-md-surface-lowest border transition-all duration-150 ${
              activeGroupId === group.id || (isMobileViewport && isMobileSelected)
                ? 'border-md-primary/45 md-elevation-2'
                : 'border-md-outline-variant/45 md-elevation-1'
            }`}
          >
            {/* Desktop Card Header */}
            <div className="hidden lg:flex w-full min-h-[46px] px-3.5 py-2 items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={isOpen}
                className="flex items-center gap-2 min-w-0 cursor-pointer text-left group/hdr"
              >
                {isOpen ? (
                  <ChevronDown className="w-4 h-4 text-md-on-surface-variant shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-md-on-surface-variant shrink-0" />
                )}
                <span className="w-7 h-7 rounded-full bg-md-primary-container/70 text-md-on-primary-container inline-flex items-center justify-center shrink-0">
                  {getGroupIcon(group.id)}
                </span>
                <span className="text-xs font-display font-semibold text-md-on-surface group-hover/hdr:text-md-primary truncate transition-colors">
                  {group.label}
                </span>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={!canMirror}
                  onClick={() => onMirrorGroup(group, extreme)}
                  title={mirrorTooltip}
                  className="md-state-layer min-h-[28px] px-2.5 py-1 text-[11px] font-medium rounded-full flex items-center gap-1 bg-md-secondary-container/80 hover:bg-md-secondary-container text-md-on-secondary-container cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>{oppExtreme === 'plus1' ? '→ +1' : '→ −1'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onResetGroup(group)}
                  title="Restablecer este bloque"
                  aria-label={`Restablecer ${group.label}`}
                  className="md-state-layer w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-md-surface-high text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Mobile Card Header */}
            <div className="lg:hidden px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-full bg-md-primary-container/70 text-md-on-primary-container inline-flex items-center justify-center shrink-0">
                  {getGroupIcon(group.id)}
                </span>
                <span className="text-xs font-display font-semibold text-md-on-surface truncate">
                  {group.label}
                </span>
                <span className="text-[11px] font-mono text-md-on-surface-variant shrink-0">
                  {extremeTag}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={!canMirror}
                  onClick={() => onMirrorGroup(group, extreme)}
                  title={mirrorTooltip}
                  className="md-state-layer px-2.5 py-1.5 rounded-full bg-md-secondary-container text-md-on-secondary-container text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{oppExtreme === 'plus1' ? '→ +1' : '→ −1'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onResetGroup(group)}
                  title="Restablecer bloque"
                  aria-label={`Restablecer ${group.label}`}
                  className="md-state-layer p-2 rounded-full hover:bg-md-surface-high text-md-on-surface-variant cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {isOpen && (
              <div className="px-3.5 pb-3.5 pt-0.5 space-y-2.5">
                {/* =========================================================
                    BLOCK 1: CABEZA Y ROSTRO (headFace)
                   ========================================================= */}
                {group.id === 'headFace' && (
                  <div className="space-y-2.5">
                    {hasHeadBase && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-primary block">
                          Base de la cabeza
                        </span>
                        {filter.showHorizontal && (
                          <>
                            <GroupSlider
                              label="Posición X"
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
                                      label: 'Cabeza · Posición X',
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
                              label="Ancho"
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
                                      label: 'Cabeza · Ancho',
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
                              label="Posición Y"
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
                                      label: 'Cabeza · Posición Y',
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
                              label="Alto"
                              infoTip="Comprime verticalmente el cráneo desde su unión con el cuello."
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
                                  scaleAxis: 'y',
                                  targetSubGroup: 'headBase',
                                });
                              }}
                              comparison={
                                compareEnabled
                                  ? buildSlotSliderComparison({
                                      id: 'ug:headBase:scaleY',
                                      label: 'Cabeza · Alto',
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
                                          scaleAxis: 'y',
                                          targetSubGroup: 'headBase',
                                        }),
                                    })
                                  : undefined
                              }
                            />
                            <GroupSlider
                              label="Ancho"
                              infoTip="Compensa la anchura lateral del cráneo al inclinar arriba o abajo."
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
                                  scaleAxis: 'x',
                                  targetSubGroup: 'headBase',
                                });
                              }}
                            />
                          </>
                        )}
                      </div>
                    )}

                    {/* Cabello */}
                    {hasHair && hasHairParallax && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-on-surface block">
                          Cabello
                        </span>
                        <GroupSlider
                          label="Paralaje"
                          infoTip="Separa el plano del flequillo respecto a la melena trasera."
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
                    )}

                    {/* Mechones laterales (solo si existen ambos en el PSD) */}
                    {hasSideHairPair && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-on-surface block">
                          Mechones laterales
                        </span>
                        {filter.showHorizontal && (
                          <>
                            <GroupSlider
                              label="Paralaje"
                              value={sideHairParallax}
                              min={-30}
                              max={30}
                              step={0.5}
                              unit="px"
                              onChange={(nextPx) =>
                                onApplyGroupDelta(group, {
                                  parallaxDelta: nextPx - sideHairParallax,
                                  targetSubGroup: 'sideHair',
                                })
                              }
                            />
                            <GroupSlider
                              label="Posición X"
                              value={sideHairAvgDx}
                              min={-40}
                              max={40}
                              step={0.5}
                              unit="px"
                              onChange={(nextDx) =>
                                onApplyGroupDelta(group, {
                                  dispDelta: nextDx - sideHairAvgDx,
                                  targetSubGroup: 'sideHair',
                                })
                              }
                            />
                            <GroupSlider
                              label="Escorzo (Izq ↔ Der)"
                              value={sideHairForeshorten}
                              min={-0.6}
                              max={0.6}
                              step={0.01}
                              unit="%"
                              neutralValue={0}
                              displayValue={formatSignedPct(sideHairForeshorten)}
                              onChange={(nextVal) =>
                                onApplyGroupDelta(group, {
                                  sideHairForeshortenDelta: nextVal - sideHairForeshorten,
                                  targetSubGroup: 'sideHair',
                                })
                              }
                            />
                          </>
                        )}
                        {filter.showVertical && (
                          <>
                            <GroupSlider
                              label="Posición Y"
                              value={sideHairAvgDy}
                              min={-40}
                              max={40}
                              step={0.5}
                              unit="px"
                              onChange={(nextDy) =>
                                onApplyGroupDelta(group, {
                                  dispDelta: nextDy - sideHairAvgDy,
                                  targetSubGroup: 'sideHair',
                                })
                              }
                            />
                            <GroupSlider
                              label="Rotación"
                              infoTip={
                                ang === 'fr' || ang === 'back0'
                                  ? 'Rota ambos mechones en sentido opuesto de forma simétrica.'
                                  : undefined
                              }
                              value={sideHairRotVal}
                              min={-20}
                              max={20}
                              step={0.5}
                              unit="°"
                              onChange={(nextRot) =>
                                onApplyGroupDelta(group, {
                                  rotDelta: nextRot - sideHairRotVal,
                                  targetSubGroup: 'sideHair',
                                })
                              }
                            />
                          </>
                        )}
                      </div>
                    )}

                    {/* Orejas */}
                    {hasEars && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-on-surface block">
                          Orejas
                        </span>
                        {filter.showHorizontal && (
                          <>
                            {hasEarParallax && (
                              <GroupSlider
                                label="Paralaje"
                                infoTip={
                                  ang === 'fr' || ang === 'back0'
                                    ? 'Separa la oreja cercana de la que gira hacia atrás.'
                                    : 'Desplaza la oreja cercana frente a la lejana.'
                                }
                                value={earParallax}
                                min={-30}
                                max={30}
                                step={0.5}
                                unit="px"
                                onChange={(nextPx) =>
                                  onApplyGroupDelta(group, {
                                    parallaxDelta: nextPx - earParallax,
                                    targetSubGroup: 'ears',
                                  })
                                }
                              />
                            )}
                            <GroupSlider
                              label="Posición X"
                              value={earAvgDx}
                              min={-40}
                              max={40}
                              step={0.5}
                              unit="px"
                              onChange={(nextDx) =>
                                onApplyGroupDelta(group, {
                                  dispDelta: nextDx - earAvgDx,
                                  targetSubGroup: 'ears',
                                })
                              }
                            />
                            {hasEarPair && (
                              <GroupSlider
                                label="Escorzo (Izq ↔ Der)"
                                infoTip="Compresión relativa entre oreja derecha e izquierda ancladas al borde del cráneo."
                                value={earForeshorten}
                                min={-0.6}
                                max={0.6}
                                step={0.01}
                                unit="%"
                                neutralValue={0}
                                displayValue={formatSignedPct(earForeshorten)}
                                onChange={(nextVal) =>
                                  onApplyGroupDelta(group, {
                                    earForeshortenDelta: nextVal - earForeshorten,
                                    targetSubGroup: 'ears',
                                  })
                                }
                              />
                            )}
                          </>
                        )}
                        {filter.showVertical && (
                          <>
                            <GroupSlider
                              label="Posición Y"
                              value={earAvgDy}
                              min={-40}
                              max={40}
                              step={0.5}
                              unit="px"
                              onChange={(nextDy) =>
                                onApplyGroupDelta(group, {
                                  dispDelta: nextDy - earAvgDy,
                                  targetSubGroup: 'ears',
                                })
                              }
                            />
                            <GroupSlider
                              label="Rotación"
                              infoTip={
                                ang === 'fr' || ang === 'back0'
                                  ? 'Rotación espejada sobre el borde de unión al cráneo.'
                                  : 'Gira sobre el borde de unión al cráneo.'
                              }
                              value={earAvgRot}
                              min={-20}
                              max={20}
                              step={0.5}
                              unit="°"
                              onChange={(nextRot) =>
                                onApplyGroupDelta(group, {
                                  rotDelta: nextRot - earAvgRot,
                                  targetSubGroup: 'ears',
                                })
                              }
                            />
                          </>
                        )}
                      </div>
                    )}

                    {/* Rasgos faciales */}
                    {hasFace && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-on-surface block">
                          Rasgos faciales
                        </span>
                        {filter.showHorizontal && (
                          <>
                            <GroupSlider
                              label="Posición X"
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
                            {hasFaceParallax && (
                              <GroupSlider
                                label="Paralaje"
                                infoTip={faceParallaxHint}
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
                            )}
                            <GroupSlider
                              label="Ancho"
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
                                });
                              }}
                            />
                          </>
                        )}
                        {filter.showVertical && (
                          <>
                            <GroupSlider
                              label="Posición Y"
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
                            {hasFaceParallax && (
                              <GroupSlider
                                label="Paralaje"
                                infoTip={faceParallaxHint}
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
                            )}
                            <GroupSlider
                              label="Alto"
                              value={faceT.scaleY}
                              min={0.65}
                              max={1.35}
                              step={0.01}
                              unit="%"
                              displayValue={(faceT.scaleY * 100).toFixed(0)}
                              onChange={(nextSY) => {
                                const cur = Math.max(0.1, faceT.scaleY);
                                const target = Math.max(0.65, Math.min(1.35, nextSY));
                                onApplyGroupDelta(group, {
                                  scaleFactor: target / cur,
                                  targetSubGroup: 'face',
                                });
                              }}
                            />
                          </>
                        )}
                      </div>
                    )}

                    {/* Sombra frente */}
                    {hasForeheadShadow && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-on-surface block">
                          Sombra de la frente
                        </span>
                        <GroupSlider
                          label={studioAxis === 'yaw' ? 'Posición X' : 'Posición Y'}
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
                    )}
                  </div>
                )}

                {/* =========================================================
                    BLOCK 2: CUELLO Y CAMISA (neckCollar)
                   ========================================================= */}
                {group.id === 'neckCollar' && (
                  <div className="space-y-2.5">
                    {hasNeck && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-md-primary">
                            Cuello
                          </span>
                          {filter.showHorizontal && (
                            <span className="text-[11px] font-mono tabular-nums text-md-on-surface-variant">
                              {neckSafeRange.minDx} a +{neckSafeRange.maxDx} px
                            </span>
                          )}
                        </div>

                        {filter.showHorizontal && (
                          <>
                            <GroupSlider
                              label="Posición X"
                              infoTip={
                                neckSafeRange.hasCollarBounds
                                  ? `Limitado automáticamente a la abertura de la camisa (${Math.round(neckSafeRange.collarW)} px frente a ${Math.round(neckSafeRange.neckW)} px).`
                                  : 'Limitado por proporción geométrica segura.'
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
                                      label: 'Cuello · Posición X',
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
                              label="Ancho"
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
                                      label: 'Cuello · Ancho',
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
                                label="Ancho (giro corporal)"
                                infoTip="Compresión adicional del cuello al girar el torso."
                                value={bodyYawNeck.scaleX ?? 1}
                                min={0.7}
                                max={1.3}
                                step={0.01}
                                unit="%"
                                displayValue={((bodyYawNeck.scaleX ?? 1) * 100).toFixed(0)}
                                onChange={(scaleX) =>
                                  onUpdateBodyYawNeck(extreme, { scaleX })
                                }
                              />
                            )}
                            {showBodyYawNeckRot && bodyYawNeck && onUpdateBodyYawNeck && (
                              <GroupSlider
                                label="Inclinación clavicular"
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
                              label="Posición Y"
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
                                      label: 'Cuello · Posición Y',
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
                              label="Alto"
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
                                      label: 'Cuello · Alto',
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
                                label="Inclinación clavicular"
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
                    )}

                    {/* Camisa / Cuello de Camisa */}
                    {hasCollar && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-on-surface block">
                          Cuello de camisa
                        </span>
                        {filter.showHorizontal && (
                          <>
                            <GroupSlider
                              label="Posición X"
                              value={collarAvgDx}
                              min={-40}
                              max={40}
                              step={0.5}
                              unit="px"
                              onChange={(nextDx) =>
                                onApplyGroupDelta(group, {
                                  dispDelta: nextDx - collarAvgDx,
                                  targetSubGroup: 'collar',
                                })
                              }
                            />
                            <GroupSlider
                              label="Ancho"
                              value={collarAvgSX}
                              min={0.65}
                              max={1.35}
                              step={0.01}
                              unit="%"
                              displayValue={(collarAvgSX * 100).toFixed(0)}
                              onChange={(nextSX) => {
                                const cur = Math.max(0.1, collarAvgSX);
                                const target = Math.max(0.65, Math.min(1.35, nextSX));
                                onApplyGroupDelta(group, {
                                  scaleFactor: target / cur,
                                  targetSubGroup: 'collar',
                                });
                              }}
                            />
                          </>
                        )}
                        {filter.showVertical && (
                          <>
                            <GroupSlider
                              label="Posición Y"
                              value={collarAvgDy}
                              min={-40}
                              max={40}
                              step={0.5}
                              unit="px"
                              onChange={(nextDy) =>
                                onApplyGroupDelta(group, {
                                  dispDelta: nextDy - collarAvgDy,
                                  targetSubGroup: 'collar',
                                })
                              }
                            />
                            <GroupSlider
                              label="Alto"
                              value={collarAvgSY}
                              min={0.65}
                              max={1.35}
                              step={0.01}
                              unit="%"
                              displayValue={(collarAvgSY * 100).toFixed(0)}
                              onChange={(nextSY) => {
                                const cur = Math.max(0.1, collarAvgSY);
                                const target = Math.max(0.65, Math.min(1.35, nextSY));
                                onApplyGroupDelta(group, {
                                  scaleFactor: target / cur,
                                  scaleAxis: 'y',
                                  targetSubGroup: 'collar',
                                });
                              }}
                            />
                            <GroupSlider
                              label="Ancho"
                              infoTip="Ajusta el ensanche o cierre horizontal del cuello de la camisa al inclinar."
                              value={collarAvgSX}
                              min={0.65}
                              max={1.35}
                              step={0.01}
                              unit="%"
                              displayValue={(collarAvgSX * 100).toFixed(0)}
                              onChange={(nextSX) => {
                                const cur = Math.max(0.1, collarAvgSX);
                                const target = Math.max(0.65, Math.min(1.35, nextSX));
                                onApplyGroupDelta(group, {
                                  scaleFactor: target / cur,
                                  scaleAxis: 'x',
                                  targetSubGroup: 'collar',
                                });
                              }}
                            />
                          </>
                        )}
                        {hasCollarParallax && (
                          <GroupSlider
                            label="Paralaje"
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
                        )}
                        <GroupSlider
                          label="Rotación"
                          value={collarAvgRot}
                          min={-20}
                          max={20}
                          step={0.5}
                          unit="°"
                          onChange={(nextRot) =>
                            onApplyGroupDelta(group, {
                              rotDelta: nextRot - collarAvgRot,
                              targetSubGroup: 'collar',
                            })
                          }
                        />
                      </div>
                    )}

                    {/* Sombra de Cuello */}
                    {hasNeckShadow && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-on-surface block">
                          Sombra del cuello
                        </span>
                        <GroupSlider
                          label={studioAxis === 'yaw' ? 'Posición X' : 'Posición Y'}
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
                    )}
                  </div>
                )}

                {/* =========================================================
                    BLOCK 3: CUERPO Y PIERNAS (bodyLegs)
                   ========================================================= */}
                {group.id === 'bodyLegs' && (
                  <div className="space-y-2.5">
                    {hasTorso && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-primary block">Torso</span>
                        {filter.showHorizontal && (
                          <>
                            <GroupSlider
                              label="Posición X"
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
                                      label: 'Torso · Posición X',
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
                              label="Ancho"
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
                                      label: 'Torso · Ancho',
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
                              label="Posición Y"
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
                                      label: 'Torso · Posición Y',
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
                              label="Alto"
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
                                  scaleAxis: 'y',
                                  targetSubGroup: 'torso',
                                });
                              }}
                              comparison={
                                compareEnabled
                                  ? buildSlotSliderComparison({
                                      id: 'ug:torso:scaleY',
                                      label: 'Torso · Alto',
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
                                          scaleAxis: 'y',
                                          targetSubGroup: 'torso',
                                        }),
                                    })
                                  : undefined
                              }
                            />
                            <GroupSlider
                              label="Ancho"
                              infoTip="Compensa la apertura o cierre de hombros al inclinar adelante o atrás."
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
                                  scaleAxis: 'x',
                                  targetSubGroup: 'torso',
                                });
                              }}
                            />
                          </>
                        )}
                        <GroupSlider
                          label="Rotación"
                          value={torsoT.rotation}
                          min={-20}
                          max={20}
                          step={0.5}
                          unit="°"
                          onChange={(nextRot) =>
                            onApplyGroupDelta(group, {
                              rotDelta: nextRot - torsoT.rotation,
                              targetSubGroup: 'torso',
                            })
                          }
                        />
                      </div>
                    )}

                    {/* Capa */}
                    {hasCloak && hasCloakParallax && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-on-surface block">Capa</span>
                        <GroupSlider
                          label="Paralaje"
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
                    )}

                    {/* Piernas separadas (solo si el PSD divide Izq/Der) */}
                    {hasSeparateLegs && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-on-surface block">
                          Piernas (Izq / Der)
                        </span>
                        {studioAxis === 'yaw' ? (
                          <>
                            <GroupSlider
                              label="Posición X"
                              value={legAvgDx}
                              min={-40}
                              max={40}
                              step={0.5}
                              unit="px"
                              onChange={(nextDx) =>
                                onApplyGroupDelta(group, {
                                  dispDelta: nextDx - legAvgDx,
                                  targetSubGroup: 'separateLegs',
                                })
                              }
                            />
                            {hasSeparateLegPair && (
                              <>
                                <GroupSlider
                                  label="Paralaje"
                                  value={legParallax}
                                  min={-40}
                                  max={40}
                                  step={0.5}
                                  unit="px"
                                  onChange={(nextPx) =>
                                    onApplyGroupDelta(group, {
                                      parallaxDelta: nextPx - legParallax,
                                      targetSubGroup: 'separateLegs',
                                    })
                                  }
                                />
                                <GroupSlider
                                  label="Escorzo (Izq ↔ Der)"
                                  value={legForeshorten}
                                  min={-0.6}
                                  max={0.6}
                                  step={0.01}
                                  unit="%"
                                  neutralValue={0}
                                  displayValue={formatSignedPct(legForeshorten)}
                                  onChange={(nextVal) =>
                                    onApplyGroupDelta(group, {
                                      legForeshortenDelta: nextVal - legForeshorten,
                                      targetSubGroup: 'separateLegs',
                                    })
                                  }
                                />
                              </>
                            )}
                          </>
                        ) : (
                          <p className="text-[11px] text-md-on-surface-variant leading-snug">
                            Fijas en Pitch para anclar el peso del personaje al suelo.
                          </p>
                        )}
                      </div>
                    )}

                    {/* Piernas (pieza única) */}
                    {hasLegs && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-on-surface block">Piernas</span>
                        {studioAxis === 'yaw' ? (
                          <>
                            <GroupSlider
                              label="Posición X"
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
                              label="Ancho"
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
                                });
                              }}
                            />
                          </>
                        ) : (
                          <p className="text-[11px] text-md-on-surface-variant leading-snug">
                            Fijas en Pitch para anclar el peso del personaje al suelo.
                          </p>
                        )}
                      </div>
                    )}

                    {/* Sombra del torso */}
                    {hasTorsoShadow && (
                      <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                        <span className="text-xs font-medium text-md-on-surface block">
                          Sombra del torso
                        </span>
                        <GroupSlider
                          label={studioAxis === 'yaw' ? 'Posición X' : 'Posición Y'}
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
                    )}
                  </div>
                )}

                {/* =========================================================
                    BLOCK 4: BRAZOS (arms)
                   ========================================================= */}
                {group.id === 'arms' && (
                  <div className="space-y-2.5">
                    {/* Compact single-row M3 Switch instead of boxed status card */}
                    <div className="px-3 py-2 rounded-xl bg-md-surface-low">
                      <M3Switch
                        id="ug-lock-resting-arms"
                        checked={studioLockRestingArms}
                        onChange={() => onToggleStudioLockRestingArms?.()}
                        label="Fijar brazos en reposo"
                        trailingAdornment={
                          <InfoTip title="Brazos en reposo" text={armRestingRuleLabel} />
                        }
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-md-surface-low space-y-2.5">
                      <span className="text-xs font-medium text-md-primary block">
                        {studioAxis === 'yaw' ? 'Giro horizontal' : 'Inclinación y hombro'}
                      </span>

                      {studioAxis === 'yaw' ? (
                        <>
                          <GroupSlider
                            label="Posición X"
                            infoTip="Desplaza ambos brazos juntos respecto al torso (útil para meter más el cercano en 3/4)."
                            value={armAvgDx}
                            min={-40}
                            max={40}
                            step={0.5}
                            unit="px"
                            onChange={(nextDx) =>
                              onApplyGroupDelta(group, {
                                dispDelta: nextDx - armAvgDx,
                                targetSubGroup: 'arms',
                              })
                            }
                          />
                          <div className="space-y-0.5">
                            <GroupSlider
                              label="Separación X"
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
                            <div className="flex justify-between text-[11px] font-mono tabular-nums text-md-on-surface-variant px-0.5">
                              <span>Der {armRT.dx > 0 ? `+${armRT.dx}` : armRT.dx} px</span>
                              <span>Izq {armLT.dx > 0 ? `+${armLT.dx}` : armLT.dx} px</span>
                            </div>
                          </div>
                          <div className="space-y-0.5">
                            <GroupSlider
                              label="Escorzo (Izq ↔ Der)"
                              value={summary.armForeshorten}
                              min={-0.5}
                              max={0.5}
                              step={0.01}
                              unit="%"
                              neutralValue={0}
                              displayValue={formatSignedPct(summary.armForeshorten)}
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
                            <div className="flex justify-between text-[11px] font-mono tabular-nums text-md-on-surface-variant px-0.5">
                              <span>Der {summary.armRightScaleXPct}%</span>
                              <span>Izq {summary.armLeftScaleXPct}%</span>
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <GroupSlider
                            label="Posición Y"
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
                                    label: 'Brazos · Posición Y',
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
                            label="Rotación"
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
                                label="Solapamiento codo"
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
                <div className="pt-1.5">
                  <button
                    type="button"
                    onClick={() => togglePieces(group.id)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-md-on-surface-variant hover:text-md-primary cursor-pointer transition-colors"
                  >
                    {openPiecesDrawer[group.id] ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>Editar por pieza ({group.slots.length})</span>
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
                            className="md-state-layer px-2.5 py-1 text-[11px] font-medium rounded-full bg-md-surface-container hover:bg-md-secondary-container text-md-on-surface hover:text-md-on-secondary-container cursor-pointer"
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
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-md-outline-variant/60 bg-md-surface-container/95 backdrop-blur-md md-elevation-3 pb-safe">
        <div className="flex items-center justify-between gap-1 px-1.5 h-15 overflow-x-auto no-scrollbar">
          {groups.map((g) => {
            const selected = resolvedMobileGroupId === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setMobileGroupId(g.id)}
                className={`min-w-[54px] min-h-[48px] flex-1 flex flex-col items-center justify-center gap-0.5 px-1 py-1 text-[11px] transition-colors cursor-pointer shrink-0 ${
                  selected ? 'text-md-on-surface font-semibold' : 'text-md-on-surface-variant'
                }`}
              >
                <span
                  className={`px-3.5 py-0.5 rounded-full transition-colors ${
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
