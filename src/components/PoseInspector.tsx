import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  ImagePlus,
  Layers,
  MoreHorizontal,
  RotateCcw,
  Wand2,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWA';
import { InfoTip } from './InfoTip';
import { M3SegmentedBar, M3SliderTrack, M3Switch } from './M3Controls';
import { filterArmPosesForView } from '../rig/armResolver';
import {
  BODY_SLOT_META,
  getBodyPitchKeys,
  getBodyPoseKeys,
  getHeadAxisKeys,
  getSlotMeta,
  HEAD_ANGLE_LABELS,
  HEAD_SLOT_META,
  k,
  resolveEffectiveBrowPivot,
  resolveEffectiveClipPupils,
  resolveEffectiveShadowFollow,
  resolveEffectiveTorsoShadowOffsetX,
} from '../rig/defaultProfiles';
import { ArmPoseCalibrationPanel } from './ArmPoseCalibrationPanel';
import { NEUTRAL_TRANSFORM } from '../rig/interpolation';
import {
  getAssignableParentOptions,
  hasCustomParentOverride,
  hasGlobalParentOverride,
  hasViewParentOverride,
  resolveEffectiveParentMap,
} from '../rig/parentHierarchy';
import {
  listBridgePosePairsForCapabilities,
  resolveBridgePoseForTransition,
} from '../rig/limitedAnimation';
import {
  buildTurnCalibrationReport,
  getRigReferenceProportions,
  isDefaultTurnCalibrationProfile,
  resolveTurnCalibrationProfile,
  sanitizeTurnCalibrationProfile,
  TURN_CALIBRATION_BOUNDS,
  TURN_CALIBRATION_GROUP_LABELS,
  validateTurnPose0Invariants,
} from '../rig/rigSuggestions';
import {
  CERVICAL_PITCH_LIMITS,
  clampNeckHorizontalToSafeRange,
  computeDynamicNeckSafeRange,
  findGroupForSlot,
  mapStudioAxisFromPoseAxis,
  resolveStudioGroups,
  type GroupAxisDeltaInput,
  type StudioGroupDescriptor,
} from '../rig/studioGroups';
import type { FrontBackPairInfo } from '../rig/slotMapping';
import type {
  ArmRigConfig,
  BodySlotId,
  BridgePoseConfig,
  CervicalBodyPitchAdjust,
  ExpressionState,
  FacialRigRules,
  HeadAngle,
  HeadSlotId,
  HierarchyCompensationMode,
  InterpCurve,
  KeyExtreme,
  LayerKeyTransform,
  Pivot9,
  PoseAxis,
  RigAssetBundle,
  RigCapabilities,
  RigDefinition,
  RigLayerAsset,
  RigPoseProfile,
  RigSlotId,
  ShadowRigRules,
  SlotParentRule,
  StudioAxis,
  StudioInspectorMode,
  StudioPreviewScope,
  TurnCalibrationGroupId,
  TurnCalibrationProfile,
  ViewSlotOverride,
} from '../types/rig';
import { Pivot9Selector } from './Pivot9Selector';
import { UnifiedGroupsInspector } from './UnifiedGroupsInspector';
import {
  buildSlotSliderComparison,
  formatComparisonDelta,
  formatComparisonValue,
  formatShortViewLabel,
  type SliderComparisonConfig,
} from '../rig/referenceComparison';
import { RefGhostTick, RefMobileChip, useReferenceCompare } from './ReferenceCompareContext';

export interface InspectorLayerMappingInfo {
  overrideKey: string;
  activeNodeKey: string;
  targetLabel: string;
  node: RigLayerAsset | null;
  override?: ViewSlotOverride;
  edited: boolean;
}

interface PoseInspectorProps {
  ang: HeadAngle;
  axis: PoseAxis;
  extreme: KeyExtreme;
  selectedSlot: RigSlotId;
  selectedSlots?: RigSlotId[];
  activeFrontBackPair?: FrontBackPairInfo | null;
  profile: RigPoseProfile;
  capabilities?: RigCapabilities;
  rigDefinition?: RigDefinition;
  bundle?: RigAssetBundle;
  expr?: ExpressionState;
  activeNodeKey?: string;
  layerMapping?: InspectorLayerMappingInfo | null;
  autoRigNotice?: string | null;
  onAxisChange: (axis: PoseAxis) => void;
  onExtremeChange: (extreme: KeyExtreme) => void;
  onSelectSlot: (slot: RigSlotId) => void;
  onClearMultiSelect?: () => void;
  onApplyRelativeMultiDelta?: (delta: {
    dx?: number;
    dy?: number;
    scaleDelta?: number;
    rotDelta?: number;
    mirrorArms?: boolean;
  }) => void;
  syncBothArms?: boolean;
  syncArmsMirror?: boolean;
  isolateAxisPreview?: boolean;
  lockZeroDrag?: boolean;
  onToggleIsolateAxisPreview?: () => void;
  onToggleLockZeroDrag?: () => void;
  onToggleSyncBothArms?: () => void;
  onToggleSyncArmsMirror?: () => void;
  onToggleEditedManually?: (
    axis: PoseAxis,
    extreme: KeyExtreme,
    slot: RigSlotId,
    edited: boolean
  ) => void;
  onUpdateTransform: (
    axis: PoseAxis,
    extreme: KeyExtreme,
    slot: RigSlotId,
    patch: Partial<LayerKeyTransform>
  ) => void;
  onUpdateParentRule?: (
    slotId: RigSlotId,
    rule: SlotParentRule | null,
    scope?: 'global' | 'view'
  ) => void;
  onUpdateArmConfig?: (armRigConfig: ArmRigConfig) => void;
  onUpdateFacialRigRules?: (patch: Partial<FacialRigRules>) => void;
  onUpdateShadowRigRules?: (patch: Partial<ShadowRigRules>) => void;
  onUpdateBridgePoses?: (bridgePoses: Record<string, BridgePoseConfig>) => void;
  onUpdateTurnCalibrationProfile?: (profile: TurnCalibrationProfile | undefined) => void;
  onChangeExpr?: (patch: Partial<ExpressionState>) => void;
  armEditTarget?: 'upper' | 'forearm';
  onArmEditTargetChange?: (target: 'upper' | 'forearm') => void;
  pickingElbowPivot?: boolean;
  pickingElbowSide?: 'Right' | 'Left' | null;
  onTogglePickingElbowPivot?: () => void;
  onStartPickingElbowPivot?: (side: 'Right' | 'Left') => void;
  onUpdateHierarchyMode?: (mode: HierarchyCompensationMode) => void;
  onUpdateClipToHeadBase?: (slotId: 'faceHair' | 'mole', enabled: boolean) => void;
  onMirrorToOpposite: (axis: PoseAxis, fromExtreme: KeyExtreme, slot: RigSlotId | RigSlotId[]) => void;
  onSuggestFullPose: (axis: PoseAxis, extreme: KeyExtreme) => void;
  onResetSlot: (axis: PoseAxis, extreme: KeyExtreme, slot: RigSlotId) => void;
  onResetSlots?: (axis: PoseAxis, extreme: KeyExtreme, slots: RigSlotId[]) => void;
  onUpdateBodyPitchCervical?: (
    extreme: 'minus1' | 'plus1',
    patch: Partial<CervicalBodyPitchAdjust>
  ) => void;
  onResetProfileToDefault: () => void;
  onReplaceLayerPng?: (file: File) => void;
  onOpenLayerPicker?: () => void;
  onRestoreLayerOrigin?: () => void;
  onOpenAddArmCombo?: (ctx: {
    side: 'Right' | 'Left';
    pass: 'Front' | 'Behind';
    upperArmPath: string;
    upperAngleLabel: string;
  }) => void;
  onDeleteCustomArmCombination?: (comboId: string, side: 'Right' | 'Left') => void;
  onJumpToPhysicsTab?: () => void;
  onSelectGroupSlots?: (slots: RigSlotId[]) => void;
  inspectorMode?: StudioInspectorMode;
  onInspectorModeChange?: (mode: StudioInspectorMode) => void;
  previewScope?: StudioPreviewScope;
  onPreviewScopeChange?: (scope: StudioPreviewScope) => void;
  onStudioAxisChange?: (axis: StudioAxis) => void;
  onStudioExtremeChange?: (extreme: KeyExtreme) => void;
  onSuggestUnifiedPose?: (extreme: KeyExtreme) => void;
  onApplyStudioGroupDelta?: (group: StudioGroupDescriptor, delta: GroupAxisDeltaInput) => void;
  onMirrorStudioGroup?: (group: StudioGroupDescriptor, fromExtreme: KeyExtreme) => void;
  onResetStudioGroup?: (group: StudioGroupDescriptor) => void;
  liveExtreme?: KeyExtreme;
  liveAxis?: StudioAxis;
  onUpdateBodyPitchForearmOverlap?: (
    extreme: 'minus1' | 'plus1',
    side: 'right' | 'left' | 'both',
    overlapPx: number
  ) => void;
  studioLockRestingArms?: boolean;
  onToggleStudioLockRestingArms?: () => void;
}

function mirrorPivotX(p: Pivot9): Pivot9 {
  if (p.endsWith('left')) return p.replace('left', 'right') as Pivot9;
  if (p.endsWith('right')) return p.replace('right', 'left') as Pivot9;
  return p;
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  neutralValue?: number;
  defaultValue?: number;
  displayValue?: string;
  onChange: (v: number) => void;
  comparison?: SliderComparisonConfig;
}

function SliderRow({
  label,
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
}: SliderRowProps) {
  const { compareEnabled, activeComparison, reportComparison, scheduleClearComparison } =
    useReferenceCompare();
  const isActive = Boolean(comparison && activeComparison?.id === comparison.id);
  const showCompare = Boolean(compareEnabled && comparison);

  const inferredNeutral =
    neutralValue !== undefined
      ? neutralValue
      : unit === '%' && min < 1 && max > 1
        ? 1
        : min < 0 && max > 0
          ? 0
          : min;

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
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-md-on-surface truncate">{label}</span>
        <div className="flex items-center gap-1 shrink-0">
          <input
            type="number"
            value={displayValue !== undefined ? Number(displayValue) : Number(value.toFixed(2))}
            step={unit === '%' ? 0.5 : step}
            onFocus={() => emitComparison(true)}
            onBlur={() => comparison && scheduleClearComparison(comparison.id)}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (!Number.isFinite(parsed)) return;
              emitComparison(true);
              onChange(unit === '%' ? parsed / 100 : parsed);
            }}
            className="w-16 px-2 py-0.5 text-right font-mono tabular-nums text-xs bg-md-surface-lowest border border-md-outline-variant/80 rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
          />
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

      <M3SliderTrack
        min={min}
        max={max}
        step={step}
        value={value}
        neutralValue={inferredNeutral}
        defaultValue={defaultValue ?? inferredNeutral}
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

export function PoseInspector({
  ang,
  axis,
  extreme,
  selectedSlot,
  selectedSlots,
  activeFrontBackPair,
  profile,
  capabilities,
  rigDefinition,
  bundle,
  expr,
  layerMapping,
  autoRigNotice,
  onAxisChange,
  onExtremeChange,
  onSelectSlot,
  onClearMultiSelect,
  onApplyRelativeMultiDelta,
  syncBothArms = false,
  syncArmsMirror = true,
  isolateAxisPreview = true,
  lockZeroDrag = true,
  onToggleIsolateAxisPreview,
  onToggleLockZeroDrag,
  onToggleSyncBothArms,
  onToggleSyncArmsMirror,
  onToggleEditedManually,
  onUpdateTransform,
  onUpdateParentRule,
  onUpdateArmConfig,
  onUpdateFacialRigRules,
  onUpdateShadowRigRules,
  onUpdateBridgePoses,
  onUpdateTurnCalibrationProfile,
  onChangeExpr,
  armEditTarget,
  onArmEditTargetChange,
  pickingElbowPivot = false,
  pickingElbowSide = null,
  onTogglePickingElbowPivot,
  onStartPickingElbowPivot,
  onUpdateHierarchyMode,
  onUpdateClipToHeadBase,
  onMirrorToOpposite,
  onSuggestFullPose,
  onResetSlot,
  onResetSlots,
  onUpdateBodyPitchCervical,
  onResetProfileToDefault,
  onReplaceLayerPng,
  onOpenLayerPicker,
  onRestoreLayerOrigin,
  onOpenAddArmCombo,
  onDeleteCustomArmCombination,
  onJumpToPhysicsTab,
  onSelectGroupSlots,
  inspectorMode = 'groups',
  onInspectorModeChange,
  previewScope = 'both',
  onPreviewScopeChange,
  onStudioAxisChange,
  onStudioExtremeChange,
  onSuggestUnifiedPose,
  onApplyStudioGroupDelta,
  onMirrorStudioGroup,
  onResetStudioGroup,
  liveExtreme,
  liveAxis,
  onUpdateBodyPitchForearmOverlap,
  studioLockRestingArms = true,
  onToggleStudioLockRestingArms,
}: PoseInspectorProps) {
  const { compareEnabled, referenceAng } = useReferenceCompare();
  const studioAxis: StudioAxis = mapStudioAxisFromPoseAxis(axis);
  const isUnifiedGroupsView =
    inspectorMode === 'groups' && Boolean(onApplyStudioGroupDelta && onMirrorStudioGroup && onResetStudioGroup);
  const isBodyAxis = axis === 'body' || axis === 'bodyPitch';
  const customSlots = capabilities?.customSlots || [];
  const matchingCustom = customSlots.find((c) => c.id === selectedSlot);

  const effectiveSlot: RigSlotId = isBodyAxis
    ? selectedSlot in BODY_SLOT_META || matchingCustom?.axisGroup === 'body'
      ? selectedSlot
      : capabilities?.availableBodySlots[0] || 'torso'
    : selectedSlot in HEAD_SLOT_META || matchingCustom?.axisGroup === 'head'
      ? selectedSlot
      : capabilities?.availableHeadSlots[0] || 'headBase';

  const isCustomSlot =
    !(effectiveSlot in HEAD_SLOT_META) && !(effectiveSlot in BODY_SLOT_META);

  const readTransformForSlot = (slotId: RigSlotId): LayerKeyTransform => {
    const slotIsCustom = !(slotId in HEAD_SLOT_META) && !(slotId in BODY_SLOT_META);
    const slotCustomDef = customSlots.find((c) => c.id === slotId);
    const fb: LayerKeyTransform = {
      ...NEUTRAL_TRANSFORM,
      pivot9: slotCustomDef?.defaultPivot9 || 'middle-center',
    };
    if (slotIsCustom) {
      if (axis === 'bodyPitch') {
        const bodyPitchKeys = getBodyPitchKeys(profile, ang);
        return bodyPitchKeys.custom?.[extreme]?.[slotId] || fb;
      }
      if (isBodyAxis) {
        const bodyKeys = getBodyPoseKeys(profile, ang);
        return bodyKeys.custom?.[extreme]?.[slotId] || fb;
      }
      const axisKeys = getHeadAxisKeys(profile, ang, axis);
      return axisKeys.custom?.[extreme]?.[slotId] || fb;
    }
    if (axis === 'bodyPitch') {
      const bodyPitchKeys = getBodyPitchKeys(profile, ang);
      return (
        (extreme === 'zero'
          ? bodyPitchKeys.zero?.[slotId as BodySlotId]
          : bodyPitchKeys[extreme]?.[slotId as BodySlotId]) || NEUTRAL_TRANSFORM
      );
    }
    if (isBodyAxis) {
      const bodyKeys = getBodyPoseKeys(profile, ang);
      return (
        (extreme === 'zero'
          ? bodyKeys.zero?.[slotId as BodySlotId]
          : bodyKeys[extreme]?.[slotId as BodySlotId]) || NEUTRAL_TRANSFORM
      );
    }
    const axisKeys = getHeadAxisKeys(profile, ang, axis);
    return (
      (extreme === 'zero'
        ? axisKeys.zero?.[slotId as HeadSlotId]
        : axisKeys[extreme]?.[slotId as HeadSlotId]) || NEUTRAL_TRANSFORM
    );
  };

  const currentTransform = readTransformForSlot(effectiveSlot);

  const meta = getSlotMeta(effectiveSlot, customSlots, ang);
  const hasViewOverrideForSlot = hasViewParentOverride(rigDefinition, ang, effectiveSlot);
  const [hierarchyScope, setHierarchyScope] = useState<'global' | 'view'>(
    hasViewOverrideForSlot ? 'view' : 'global'
  );
  const [bridgePosesOpen, setBridgePosesOpen] = useState(false);
  const [turnCalibOpen, setTurnCalibOpen] = useState(false);
  const [turnCalibAiBusy, setTurnCalibAiBusy] = useState(false);
  const [turnCalibAiNotice, setTurnCalibAiNotice] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [cervicalFineOpen, setCervicalFineOpen] = useState(false);
  const [confirmResetProfile, setConfirmResetProfile] = useState(false);
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);
  const [localArmEditTarget, setLocalArmEditTarget] = useState<'upper' | 'forearm'>('upper');
  const layerPngInputRef = useRef<HTMLInputElement | null>(null);
  const isOnline = useOnlineStatus();
  const activeArmEditTarget = armEditTarget ?? localArmEditTarget;
  const setActiveArmEditTarget = (t: 'upper' | 'forearm') => {
    if (onArmEditTargetChange) onArmEditTargetChange(t);
    else setLocalArmEditTarget(t);
  };

  useEffect(() => {
    setHierarchyScope(hasViewOverrideForSlot ? 'view' : 'global');
  }, [effectiveSlot, ang, hasViewOverrideForSlot]);

  useEffect(() => {
    setConfirmResetProfile(false);
  }, [ang, selectedSlot]);

  const unifiedPair = activeFrontBackPair || null;
  const isGenericMultiSelect = Boolean(
    selectedSlots && selectedSlots.length > 1 && !unifiedPair
  );
  const isNeckInBodyAxis = Boolean(
    isBodyAxis && !isGenericMultiSelect && (selectedSlot === 'neck' || selectedSlot === 'neckShadow')
  );
  const isArmSlot = !isNeckInBodyAxis && (effectiveSlot === 'armRight' || effectiveSlot === 'armLeft');
  const activeArmSide = effectiveSlot === 'armLeft' ? 'Left' : 'Right';
  const activeArmCode =
    isArmSlot && expr
      ? activeArmSide === 'Right'
        ? expr.armR
        : expr.armL
      : '';
  const availableArmPosesForView = useMemo(() => {
    if (!isArmSlot || !capabilities) return [];
    return filterArmPosesForView(capabilities, activeArmSide, ang);
  }, [isArmSlot, capabilities, activeArmSide, ang]);
  const activeArmPoseInfo = useMemo(() => {
    if (!isArmSlot || !capabilities) return undefined;
    const allList =
      activeArmSide === 'Right' ? capabilities.armPosesRight : capabilities.armPosesLeft;
    return allList.find((a) => a.id === activeArmCode) || availableArmPosesForView[0] || allList[0];
  }, [isArmSlot, capabilities, activeArmSide, activeArmCode, availableArmPosesForView]);
  const isEditingForearmSegment = Boolean(
    isArmSlot && activeArmPoseInfo?.isSplit && activeArmEditTarget === 'forearm'
  );

  const update = (patch: Partial<LayerKeyTransform>) => {
    onUpdateTransform(axis, extreme, effectiveSlot, patch);
  };

  const isVerticalAxis = axis === 'pitch' || axis === 'bodyPitch';
  const isHorizontalAxis = axis === 'yaw' || axis === 'body';

  useEffect(() => {
    if (axis !== 'bodyPitch' || extreme === 'zero') {
      setCervicalFineOpen(false);
      return;
    }
    const cerv = getBodyPitchKeys(profile, ang).cervicalAdjust?.[extreme];
    setCervicalFineOpen(Math.abs(cerv?.dx ?? 0) > 0.1);
  }, [axis, extreme, ang, selectedSlot]);
  const pairFrontTransform = unifiedPair ? readTransformForSlot(unifiedPair.frontSlot) : null;
  const pairBackTransform = unifiedPair ? readTransformForSlot(unifiedPair.backSlot) : null;
  const pairParallaxPx =
    pairFrontTransform && pairBackTransform
      ? Math.round(
          ((isVerticalAxis ? pairBackTransform.dy : pairBackTransform.dx) -
            (isVerticalAxis ? pairFrontTransform.dy : pairFrontTransform.dx)) *
            10
        ) / 10
      : 0;

  return (
    <div className="space-y-2.5 lg:space-y-4">
      {/* Compact single-row mobile header: Yaw/Pitch · -1/0/+1 · ⋯ */}
      <div className="lg:hidden flex items-center gap-1.5">
        <M3SegmentedBar<StudioAxis>
          size="sm"
          className="shrink-0"
          value={liveAxis ?? studioAxis}
          onChange={(id) => {
            if (onStudioAxisChange) {
              onStudioAxisChange(id);
            } else {
              onAxisChange(isBodyAxis ? (id === 'pitch' ? 'bodyPitch' : 'body') : id);
            }
          }}
          options={[
            { id: 'yaw', label: 'Yaw', activeTone: 'primary' },
            { id: 'pitch', label: 'Pitch', activeTone: 'primary' },
          ]}
        />

        <M3SegmentedBar<KeyExtreme>
          size="sm"
          mono
          className="flex-1"
          value={liveExtreme ?? extreme}
          onChange={(ext) =>
            onStudioExtremeChange ? onStudioExtremeChange(ext) : onExtremeChange(ext)
          }
          options={[
            { id: 'minus1', label: '−1', activeTone: 'warning' },
            { id: 'zero', label: '0', activeTone: 'tertiary' },
            { id: 'plus1', label: '+1', activeTone: 'primary' },
          ]}
        />

        <button
          type="button"
          onClick={() => setMobileControlsOpen((v) => !v)}
          aria-label="Más opciones de pose y auto-rig"
          className={`p-2 rounded-full border shrink-0 cursor-pointer transition-colors ${
            mobileControlsOpen
              ? 'border-md-primary/40 bg-md-secondary-container text-md-on-secondary-container'
              : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface'
          }`}
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* Unified Axis, Key Extreme, Preview Scope & Auto-rig Bar */}
      <div
        className={`${
          mobileControlsOpen ? 'block' : 'hidden lg:block'
        } space-y-2.5 pb-3 border-b border-md-outline-variant/75`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-md-on-surface truncate">
            {isUnifiedGroupsView
              ? `${studioAxis === 'yaw' ? 'Yaw · Giro' : 'Pitch · Inclinación'} (${HEAD_ANGLE_LABELS[ang]})`
              : axis === 'bodyPitch'
                ? `Inclinación Corporal (${HEAD_ANGLE_LABELS[ang]})`
                : isBodyAxis
                  ? `Giro Corporal (${HEAD_ANGLE_LABELS[ang]})`
                  : `Eje de Cabeza (${HEAD_ANGLE_LABELS[ang]})`}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {!confirmResetProfile ? (
              <button
                type="button"
                onClick={() => setConfirmResetProfile(true)}
                className="text-[11px] font-medium text-md-on-surface-variant hover:text-md-primary transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Restaurar todas las poses clave de todas las vistas al perfil neutro"
              >
                Restaurar base
              </button>
            ) : (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmResetProfile(false);
                    onResetProfileToDefault();
                  }}
                  className="px-2.5 py-0.5 text-[11px] font-medium rounded-full bg-md-error text-md-on-error hover:brightness-110 cursor-pointer"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetProfile(false)}
                  className="px-2.5 py-0.5 text-[11px] rounded-full border border-md-outline-variant text-md-on-surface hover:bg-md-surface-container cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 2-Way Unified Axis Switch: Yaw vs Pitch (desktop only) */}
        <div className="hidden lg:block">
          <M3SegmentedBar<StudioAxis>
            value={liveAxis ?? studioAxis}
            onChange={(id) => {
              if (onStudioAxisChange) {
                onStudioAxisChange(id);
              } else {
                onAxisChange(isBodyAxis ? (id === 'pitch' ? 'bodyPitch' : 'body') : id);
              }
            }}
            options={[
              { id: 'yaw', label: 'Yaw (Horizontal)', activeTone: 'primary' },
              { id: 'pitch', label: 'Pitch (Vertical)', activeTone: 'primary' },
            ]}
          />
        </div>

        {/* Pose -1 / 0 / +1 Selector (desktop only) */}
        <div className="hidden lg:block">
          <M3SegmentedBar<KeyExtreme>
            mono
            value={liveExtreme ?? extreme}
            onChange={(ext) =>
              onStudioExtremeChange ? onStudioExtremeChange(ext) : onExtremeChange(ext)
            }
            options={[
              { id: 'minus1', label: 'Pose −1', activeTone: 'warning' },
              { id: 'zero', label: 'Pose 0', activeTone: 'tertiary' },
              { id: 'plus1', label: 'Pose +1', activeTone: 'primary' },
            ]}
          />
        </div>

        {/* 3-Way Preview Isolation Toggle (Ambos | Cabeza | Cuerpo) */}
        {onPreviewScopeChange && (
          <div className="space-y-1">
            <span className="block text-[11px] font-medium text-md-on-surface-variant px-1">
              Previsualizar en lienzo
            </span>
            <M3SegmentedBar<StudioPreviewScope>
              size="sm"
              value={previewScope}
              onChange={onPreviewScopeChange}
              options={[
                { id: 'both', label: 'Ambos', activeTone: 'secondary' },
                { id: 'head', label: 'Cabeza', activeTone: 'secondary' },
                { id: 'body', label: 'Cuerpo', activeTone: 'secondary' },
              ]}
            />
          </div>
        )}

        {(onToggleIsolateAxisPreview || onToggleLockZeroDrag) && (
          <div className="space-y-1.5 px-1 pt-0.5">
            {onToggleIsolateAxisPreview && (
              <M3Switch
                checked={isolateAxisPreview}
                onChange={onToggleIsolateAxisPreview}
                label="Aislar eje al editar"
                title="Al cambiar o editar un eje (p. ej. Pitch), pone automáticamente el eje opuesto (Yaw) en 0."
                trailingAdornment={
                  <InfoTip
                    title="Aislar eje al editar"
                    text="Al cambiar o editar un eje (por ejemplo Pitch), pone el eje opuesto (Yaw) en 0 automáticamente para evitar vistas diagonales mientras calibras."
                  />
                }
              />
            )}
            {onToggleLockZeroDrag && (
              <M3Switch
                checked={lockZeroDrag}
                onChange={onToggleLockZeroDrag}
                label="Bloquear arrastre en Pose 0"
                title="Evita mover accidentalmente la Pose 0 al hacer clic y arrastrar capas en el lienzo."
                trailingAdornment={
                  <InfoTip
                    title="Bloquear arrastre en Pose 0"
                    text="Protege la postura base neutra (0) para no desplazar capas por error al hacer clic o arrastrar en el lienzo."
                  />
                }
              />
            )}
          </div>
        )}

        {/* Unified or Scoped Auto-rig Button (M3 Tonal Pill) */}
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() =>
              isUnifiedGroupsView && onSuggestUnifiedPose
                ? onSuggestUnifiedPose(extreme)
                : onSuggestFullPose(axis, extreme)
            }
            title="Calcula automáticamente −1 y +1 en esta vista respetando capas editadas manualmente"
            className="flex-1 min-w-0 min-h-[38px] flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-medium rounded-full bg-md-secondary-container text-md-on-secondary-container md-state-layer md-elevation-1 cursor-pointer whitespace-nowrap"
          >
            <Wand2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isUnifiedGroupsView
                ? 'Auto-rig ±1'
                : isGenericMultiSelect
                  ? `Auto-rig ±1 · ${selectedSlots?.length} piezas`
                  : `Auto-rig ±1 · ${isBodyAxis ? 'Cuerpo' : 'Cabeza'}`}
            </span>
          </button>
          <InfoTip
            title="Auto-rig −1 y +1"
            text="Calcula automáticamente los extremos de giro (−1 y +1) según las proporciones reales del personaje, respetando las capas que ya hayas ajustado manualmente."
          />
        </div>

        {/* Mode Switch Bar when inspecting a single piece */}
        {!isUnifiedGroupsView && onInspectorModeChange && (
          <button
            type="button"
            onClick={() => onInspectorModeChange('groups')}
            className="w-full min-h-[36px] flex items-center justify-between gap-2 px-3.5 py-1.5 text-xs font-medium rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface md-state-layer cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-2">
              <ArrowLeft className="w-3.5 h-3.5 text-md-primary shrink-0" />
              <span>Volver a Grupos</span>
            </span>
            <span className="text-[11px] text-md-on-surface-variant">Vista por pieza</span>
          </button>
        )}

        {autoRigNotice && (
          <div className="text-[11px] text-md-on-warning-container bg-md-warning-container rounded-xl px-3 py-2 leading-snug">
            {autoRigNotice}
          </div>
        )}
      </div>

      {isUnifiedGroupsView ? (
        <UnifiedGroupsInspector
          ang={ang}
          studioAxis={studioAxis}
          extreme={extreme}
          profile={profile}
          capabilities={capabilities}
          rigDefinition={rigDefinition}
          bundle={bundle}
          expr={expr}
          activeGroupId={findGroupForSlot(
            effectiveSlot,
            resolveStudioGroups(capabilities, ang)
          )}
          studioLockRestingArms={studioLockRestingArms}
          onToggleStudioLockRestingArms={onToggleStudioLockRestingArms}
          onApplyGroupDelta={onApplyStudioGroupDelta!}
          onMirrorGroup={onMirrorStudioGroup!}
          onResetGroup={onResetStudioGroup!}
          onUpdateNeckHeadTransform={(patch) => {
            const safePatch =
              studioAxis === 'yaw' && patch.dx !== undefined && bundle
                ? {
                    ...patch,
                    dx: clampNeckHorizontalToSafeRange(
                      patch.dx,
                      computeDynamicNeckSafeRange(bundle, ang)
                    ),
                  }
                : patch;
            onUpdateTransform(studioAxis, extreme, 'neck', safePatch);
          }}
          onUpdateBodyPitchCervical={(ext, patch) => onUpdateBodyPitchCervical?.(ext, patch)}
          onUpdateBodyPitchForearmOverlap={onUpdateBodyPitchForearmOverlap}
          onUpdateArmConfig={onUpdateArmConfig}
          onUpdateFacialRigRules={onUpdateFacialRigRules}
          onUpdateShadowRigRules={onUpdateShadowRigRules}
          pickingElbowPivot={pickingElbowPivot}
          pickingElbowSide={pickingElbowSide}
          onStartPickingElbowPivot={onStartPickingElbowPivot}
          onOpenAddArmCombo={onOpenAddArmCombo}
          onDeleteCustomArmCombination={onDeleteCustomArmCombination}
          onChangeExpr={onChangeExpr}
          onEnterPieceMode={(slotId) => {
            onSelectSlot(slotId);
            onInspectorModeChange?.('piece');
          }}
          onExtremeChange={(ext) =>
            onStudioExtremeChange ? onStudioExtremeChange(ext) : onExtremeChange(ext)
          }
        />
      ) : (
      <>

      {/* Selected Slot / Group Header */}
      <div className="space-y-3 pb-3.5 border-b border-md-outline-variant/60">
        {isGenericMultiSelect ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-md-on-surface leading-tight">
                Selección múltiple ({selectedSlots?.length})
              </h3>
              {onClearMultiSelect && (
                <button
                  type="button"
                  onClick={onClearMultiSelect}
                  className="text-[11px] font-medium text-md-primary hover:underline cursor-pointer whitespace-nowrap"
                >
                  Editar 1 capa
                </button>
              )}
            </div>

            {/* Interactive chip selector to jump directly to a single component */}
            <div className="flex flex-wrap gap-1.5">
              {selectedSlots?.map((slotId) => {
                const chipLabel = getSlotMeta(slotId, customSlots, ang).label.split(' (')[0];
                return (
                  <button
                    key={slotId}
                    type="button"
                    onClick={() => onSelectSlot(slotId)}
                    title={`Calibrar solo «${chipLabel}»`}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-full bg-md-surface-low md-elevation-1 hover:bg-md-secondary-container text-md-on-surface hover:text-md-on-secondary-container cursor-pointer transition-colors"
                  >
                    {chipLabel}
                  </button>
                );
              })}
            </div>

            {onApplyRelativeMultiDelta && (
              <div className="p-3 rounded-2xl bg-md-surface-low md-elevation-1 space-y-2.5">
                <p className="text-[11px] text-md-on-surface-variant leading-snug">
                  Ajuste relativo ({extreme === 'zero' ? 'Pose 0' : extreme === 'plus1' ? 'Pose +1' : 'Pose −1'})
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ dx: -2 })}
                    className="py-1.5 text-[11px] font-mono tabular-nums rounded-full bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant/60 cursor-pointer transition-colors"
                  >
                    X −2
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ dx: 2 })}
                    className="py-1.5 text-[11px] font-mono tabular-nums rounded-full bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant/60 cursor-pointer transition-colors"
                  >
                    X +2
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ dy: -2 })}
                    className="py-1.5 text-[11px] font-mono tabular-nums rounded-full bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant/60 cursor-pointer transition-colors"
                  >
                    Y −2
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ dy: 2 })}
                    className="py-1.5 text-[11px] font-mono tabular-nums rounded-full bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant/60 cursor-pointer transition-colors"
                  >
                    Y +2
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ scaleDelta: -0.02 })}
                    className="py-1.5 text-[11px] font-mono tabular-nums rounded-full bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant/60 cursor-pointer transition-colors"
                  >
                    Esc −2%
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ scaleDelta: 0.02 })}
                    className="py-1.5 text-[11px] font-mono tabular-nums rounded-full bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant/60 cursor-pointer transition-colors"
                  >
                    Esc +2%
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ rotDelta: -1 })}
                    className="py-1.5 text-[11px] font-mono tabular-nums rounded-full bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant/60 cursor-pointer transition-colors"
                  >
                    Rot −1°
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ rotDelta: 1 })}
                    className="py-1.5 text-[11px] font-mono tabular-nums rounded-full bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant/60 cursor-pointer transition-colors"
                  >
                    Rot +1°
                  </button>
                </div>
                {selectedSlots?.includes('armRight') && selectedSlots?.includes('armLeft') && (
                  <div className="space-y-2 pt-2 border-t border-md-outline-variant/60">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-md-on-surface">
                      <span className="font-medium">Simetría de brazos</span>
                      {onToggleSyncBothArms && (
                        <M3Switch
                          checked={syncBothArms}
                          onChange={() => onToggleSyncBothArms()}
                          label="Vincular"
                        />
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onApplyRelativeMultiDelta({ dx: 2, mirrorArms: true })}
                        className="py-1.5 text-[11px] font-medium rounded-full bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 text-md-on-secondary-container cursor-pointer transition-all"
                        title="Abrir ambos brazos hacia afuera de forma simétrica"
                      >
                        Abrir
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyRelativeMultiDelta({ dx: -2, mirrorArms: true })}
                        className="py-1.5 text-[11px] font-medium rounded-full bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 text-md-on-secondary-container cursor-pointer transition-all"
                        title="Cerrar ambos brazos hacia el centro de forma simétrica"
                      >
                        Cerrar
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyRelativeMultiDelta({ rotDelta: -1, mirrorArms: true })}
                        className="py-1.5 text-[11px] font-mono tabular-nums rounded-full bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 text-md-on-secondary-container cursor-pointer transition-all"
                        title="Rotación opuesta (-1° / +1°)"
                      >
                        ∠ −/+
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyRelativeMultiDelta({ rotDelta: 1, mirrorArms: true })}
                        className="py-1.5 text-[11px] font-mono tabular-nums rounded-full bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 text-md-on-secondary-container cursor-pointer transition-all"
                        title="Rotación opuesta (+1° / -1°)"
                      >
                        ∠ +/−
                      </button>
                    </div>
                  </div>
                )}
                {onMirrorToOpposite && extreme !== 'zero' && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onMirrorToOpposite(axis, extreme, selectedSlots || [])}
                      className="w-full flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 text-md-on-secondary-container transition-all cursor-pointer"
                      title="Copia las capas seleccionadas al extremo opuesto invirtiendo X, rotación y pivote"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Simetrizar a {extreme === 'plus1' ? '−1' : '+1'}
                    </button>
                  </div>
                )}
              </div>
            )}
            {onResetSlots && (
              <button
                type="button"
                onClick={() => onResetSlots(axis, extreme, selectedSlots || [])}
                title={`Restaura las capas seleccionadas en ${extreme === 'zero' ? 'Pose 0' : extreme === 'plus1' ? 'Pose +1' : 'Pose −1'} a valores neutros`}
                className="w-full flex items-center justify-center gap-1.5 px-4 py-2 text-[11px] font-medium rounded-full bg-md-surface-low md-elevation-1 hover:bg-md-surface-high text-md-on-surface transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-md-on-surface-variant" />
                Restablecer ({selectedSlots?.length}) en {extreme === 'zero' ? 'Pose 0' : extreme === 'plus1' ? 'Pose +1' : 'Pose −1'}
              </button>
            )}
          </div>
        ) : isNeckInBodyAxis ? (
          <div className="p-3 rounded-2xl bg-md-surface-low md-elevation-1 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-medium text-md-on-surface leading-tight">
                    {selectedSlot === 'neckShadow' ? 'Sombra del Cuello' : 'Cuello'}
                  </h3>
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-md-secondary-container text-md-on-secondary-container">
                    {axis === 'bodyPitch' ? 'Inclinación Corporal' : 'Giro Corporal'}
                  </span>
                </div>
                <p className="text-[11px] text-md-on-surface-variant leading-relaxed mt-1.5">
                  {axis === 'bodyPitch'
                    ? 'En inclinación corporal se ajusta desde «Ajuste cervical» para no alterar la Cabeza.'
                    : 'En giro corporal sigue automáticamente al torso y la cabeza.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {axis === 'bodyPitch' && extreme === 'zero' && (
                <>
                  <button
                    type="button"
                    onClick={() => onExtremeChange('minus1')}
                    className="px-3 py-1.5 text-[11px] font-medium rounded-full bg-md-warning-container text-md-on-warning-container hover:brightness-95 cursor-pointer"
                  >
                    Pose −1 (atrás)
                  </button>
                  <button
                    type="button"
                    onClick={() => onExtremeChange('plus1')}
                    className="px-3 py-1.5 text-[11px] font-medium rounded-full bg-md-secondary-container text-md-on-secondary-container hover:brightness-95 cursor-pointer"
                  >
                    Pose +1 (adelante)
                  </button>
                </>
              )}
              {axis === 'body' && (
                <button
                  type="button"
                  onClick={() => onAxisChange('bodyPitch')}
                  className="px-3 py-1.5 text-[11px] font-medium rounded-full bg-md-secondary-container text-md-on-secondary-container hover:brightness-95 cursor-pointer"
                >
                  Ir a Inclinación Corporal
                </button>
              )}
              <button
                type="button"
                onClick={() => onAxisChange(axis === 'bodyPitch' ? 'pitch' : 'yaw')}
                className="px-3 py-1.5 text-[11px] font-medium rounded-full border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface cursor-pointer"
              >
                Editar en Cabeza ({axis === 'bodyPitch' ? 'Pitch' : 'Yaw'}) →
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-medium text-md-on-surface leading-tight">
                    {unifiedPair
                      ? `${unifiedPair.label}`
                      : meta.label}
                  </h3>
                  {unifiedPair && (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-md-secondary-container text-md-on-secondary-container">
                      {unifiedPair.middleSlots.length > 0
                        ? 'Frente + Medio + Trasero'
                        : 'Frente + Trasero'}
                    </span>
                  )}
                  {isCustomSlot && (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-md-tertiary-container text-md-on-tertiary-container">
                      Custom
                    </span>
                  )}
                  {currentTransform.editedManually && (
                    <button
                      type="button"
                      onClick={() => onToggleEditedManually?.(axis, extreme, effectiveSlot, false)}
                      title="Editada manualmente: Auto-rig no la sobrescribe. Clic para liberar."
                      className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-md-warning-container text-md-on-warning-container hover:brightness-95 cursor-pointer"
                    >
                      Manual
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-md-on-surface-variant leading-relaxed mt-1">
                  {unifiedPair
                    ? isVerticalAxis
                      ? 'Frontal y trasero se mueven juntos conservando el paralaje vertical.'
                      : unifiedPair.shareHorizontalScale
                        ? 'Frontal y trasero comparten compresión horizontal con paralaje relativo.'
                        : 'Frontal y trasero conservan su paralaje y ancho independientes.'
                    : meta.tip}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onResetSlot(axis, extreme, effectiveSlot)}
                title="Restaurar esta capa a valores neutros"
                className="w-8 h-8 flex items-center justify-center rounded-full text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {unifiedPair && (
              <div className="p-3 rounded-2xl bg-md-surface-low md-elevation-1 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-medium text-md-on-surface">
                    Frente ↔ Trasero
                  </span>
                  <div className="flex items-center gap-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onSelectSlot(unifiedPair.frontSlot)}
                      className="px-2.5 py-0.5 text-[11px] font-medium rounded-full bg-md-surface-lowest border border-md-outline-variant/60 hover:bg-md-surface-high text-md-on-surface cursor-pointer"
                      title="Calibrar únicamente la capa Frontal"
                    >
                      Frontal
                    </button>
                    {unifiedPair.middleSlots.map((ms) => (
                      <button
                        key={ms}
                        type="button"
                        onClick={() => onSelectSlot(ms)}
                        className="px-2.5 py-0.5 text-[11px] font-medium rounded-full bg-md-surface-lowest border border-md-outline-variant/60 hover:bg-md-surface-high text-md-on-surface cursor-pointer"
                      >
                        {getSlotMeta(ms, customSlots, ang).label.split(' (')[0]}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => onSelectSlot(unifiedPair.backSlot)}
                      className="px-2.5 py-0.5 text-[11px] font-medium rounded-full bg-md-surface-lowest border border-md-outline-variant/60 hover:bg-md-surface-high text-md-on-surface cursor-pointer"
                      title="Calibrar únicamente la capa Trasera"
                    >
                      Trasero
                    </button>
                  </div>
                </div>

                {pairFrontTransform && pairBackTransform && (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-md-on-surface">
                          {isVerticalAxis ? 'Paralaje vertical' : 'Paralaje horizontal'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono tabular-nums text-xs text-md-primary font-medium">
                            {pairParallaxPx > 0 ? `+${pairParallaxPx}` : pairParallaxPx}px
                          </span>
                          {Math.abs(pairParallaxPx) > 0.1 && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateTransform(
                                  axis,
                                  extreme,
                                  unifiedPair.backSlot,
                                  isVerticalAxis
                                    ? { dy: Math.round(pairFrontTransform.dy * 100) / 100 }
                                    : { dx: Math.round(pairFrontTransform.dx * 100) / 100 }
                                )
                              }
                              className="text-[11px] font-medium text-md-primary hover:underline cursor-pointer"
                            >
                              0px
                            </button>
                          )}
                        </div>
                      </div>
                      <M3SliderTrack
                        min={-35}
                        max={35}
                        step={0.5}
                        value={pairParallaxPx}
                        neutralValue={0}
                        onChange={(offset) =>
                          onUpdateTransform(
                            axis,
                            extreme,
                            unifiedPair.backSlot,
                            isVerticalAxis
                              ? { dy: Math.round((pairFrontTransform.dy + offset) * 100) / 100 }
                              : { dx: Math.round((pairFrontTransform.dx + offset) * 100) / 100 }
                          )
                        }
                        onReset={() =>
                          onUpdateTransform(
                            axis,
                            extreme,
                            unifiedPair.backSlot,
                            isVerticalAxis
                              ? { dy: Math.round(pairFrontTransform.dy * 100) / 100 }
                              : { dx: Math.round(pairFrontTransform.dx * 100) / 100 }
                          )
                        }
                      />
                    </div>

                    {!unifiedPair.shareHorizontalScale && (
                      <div className="pt-2 border-t border-md-outline-variant/60 space-y-2">
                        <SliderRow
                          label="Ancho Trasero"
                          value={pairBackTransform.scaleX}
                          min={0.4}
                          max={1.4}
                          step={0.005}
                          unit="%"
                          neutralValue={1}
                          displayValue={(pairBackTransform.scaleX * 100).toFixed(1)}
                          onChange={(scaleX) =>
                            onUpdateTransform(axis, extreme, unifiedPair.backSlot, { scaleX })
                          }
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {extreme !== 'zero' && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => onMirrorToOpposite(axis, extreme, effectiveSlot)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 text-[11px] font-medium rounded-full bg-md-surface-low md-elevation-1 hover:bg-md-secondary-container text-md-on-surface hover:text-md-on-secondary-container transition-colors cursor-pointer whitespace-nowrap"
                  title="Copia esta capa al extremo opuesto invirtiendo X, rotación y pivote"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Simetrizar a {extreme === 'plus1' ? '−1' : '+1'}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Unified Arm Calibration Panel */}
      {isArmSlot && onUpdateArmConfig && (
        <div className="space-y-2.5">
          <ArmPoseCalibrationPanel
            ang={ang}
            side={activeArmSide}
            capabilities={capabilities}
            rigDefinition={rigDefinition}
            bundle={bundle}
            expr={expr}
            onChangeExpr={onChangeExpr}
            onUpdateArmConfig={onUpdateArmConfig}
            variant="piece"
            armEditTarget={activeArmEditTarget}
            onArmEditTargetChange={setActiveArmEditTarget}
            pickingElbowPivot={pickingElbowPivot}
            pickingElbowSide={pickingElbowSide}
            onStartPickingElbowPivot={(s) =>
              onStartPickingElbowPivot ? onStartPickingElbowPivot(s) : onTogglePickingElbowPivot?.()
            }
            onOpenAddArmCombo={onOpenAddArmCombo}
            onDeleteCustomArmCombination={onDeleteCustomArmCombination}
          />

          {onToggleSyncBothArms && (
            <div
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-2xl transition-colors ${
                syncBothArms
                  ? 'bg-md-secondary-container/60 md-elevation-1'
                  : 'bg-md-surface-low md-elevation-1'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <M3Switch
                  checked={syncBothArms}
                  onChange={() => onToggleSyncBothArms()}
                  label="Vincular ambos brazos"
                />
                <InfoTip
                  title="Vincular ambos brazos"
                  text="Replica tus cambios hacia el brazo opuesto. «Espejo» invierte X, rotación y pivote; «Igual» copia los mismos signos."
                />
              </div>
              {syncBothArms && onToggleSyncArmsMirror && (
                <button
                  type="button"
                  onClick={onToggleSyncArmsMirror}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-full bg-md-primary text-md-on-primary hover:brightness-110 cursor-pointer whitespace-nowrap transition-all"
                  title="Alternar entre copia espejada o en el mismo sentido"
                >
                  {syncArmsMirror ? 'Espejo ↔' : 'Igual →'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Contextual Rig Config Options */}
      {expr && onChangeExpr && (() => {
        const activeList =
          selectedSlots && selectedSlots.length > 0 ? selectedSlots : [effectiveSlot];
        const isGroupEdit = activeList.length > 1 && !unifiedPair;
        const showTorsoOpts = activeList.some((s) => s === 'torso' || s === 'torsoShadow');
        const showNeckOpts = activeList.some((s) => s === 'neck' || s === 'neckShadow');
        const hasBothShirtCollars = Boolean(
          capabilities?.availableBodySlots.includes('neckBody') &&
            capabilities?.availableBodySlots.includes('shirtBack')
        );
        const showGroupShirtParallax =
          isGroupEdit &&
          hasBothShirtCollars &&
          activeList.some((s) => s === 'neckBody' || s === 'shirtBack');
        const hasTorsoShadow = Boolean(capabilities?.availableBodySlots.includes('torsoShadow'));
        const showGroupTorsoShadow = showTorsoOpts && hasTorsoShadow;
        const showHairOpts = activeList.some(
          (s) =>
            s === 'frontHair' ||
            s === 'backHair' ||
            s === 'middleLock' ||
            s === 'sideHairRight' ||
            s === 'sideHairLeft'
        );
        const showCloakOpts = Boolean(capabilities?.hasCloak) && activeList.includes('cloak');

        const showFacialOpts = activeList.some(
          (s) => s === 'farEye' || s === 'nearEye' || s === 'farBrow' || s === 'nearBrow'
        );

        const showBodyPitchCervical = Boolean(
          axis === 'bodyPitch' &&
            extreme !== 'zero' &&
            (showTorsoOpts || showNeckOpts) &&
            onUpdateBodyPitchCervical
        );

        const hasPhysicsShortcut = Boolean(
          onJumpToPhysicsTab && (showTorsoOpts || showNeckOpts || showHairOpts || showCloakOpts)
        );

        if (
          !showNeckOpts &&
          !showFacialOpts &&
          !showGroupShirtParallax &&
          !showGroupTorsoShadow &&
          !showBodyPitchCervical &&
          !hasPhysicsShortcut
        ) {
          return null;
        }

        const collarAxis: PoseAxis = axis === 'bodyPitch' ? 'bodyPitch' : 'body';
        const collarIsVertical = collarAxis === 'bodyPitch';
        const bodyKeysForCollar =
          collarAxis === 'bodyPitch'
            ? getBodyPitchKeys(profile, ang)
            : getBodyPoseKeys(profile, ang);
        const collarFrontT =
          (extreme === 'zero'
            ? bodyKeysForCollar.zero?.neckBody
            : bodyKeysForCollar[extreme]?.neckBody) || NEUTRAL_TRANSFORM;
        const collarBackT =
          (extreme === 'zero'
            ? bodyKeysForCollar.zero?.shirtBack
            : bodyKeysForCollar[extreme]?.shirtBack) || NEUTRAL_TRANSFORM;
        const collarParallaxPx =
          Math.round(
            ((collarIsVertical ? collarBackT.dy : collarBackT.dx) -
              (collarIsVertical ? collarFrontT.dy : collarFrontT.dx)) *
              10
          ) / 10;
        const torsoShadowT =
          (extreme === 'zero'
            ? bodyKeysForCollar.zero?.torsoShadow
            : bodyKeysForCollar[extreme]?.torsoShadow) || NEUTRAL_TRANSFORM;
        const torsoShadowOffsetPx =
          Math.round((collarIsVertical ? torsoShadowT.dy : torsoShadowT.dx) * 10) / 10;
        const bodyPitchKeysForCerv = getBodyPitchKeys(profile, ang);
        const cervicalExtAdj =
          extreme === 'zero' ? undefined : bodyPitchKeysForCerv.cervicalAdjust?.[extreme];
        const cervicalDx = Math.round((cervicalExtAdj?.dx ?? 0) * 10) / 10;
        const cervicalDy = Math.round((cervicalExtAdj?.dy ?? 0) * 10) / 10;
        const cervicalScaleY = Math.round((cervicalExtAdj?.scaleY ?? 1) * 100);

        return (
          <div className="p-3 rounded-2xl bg-md-surface-low md-elevation-1 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-md-on-surface">
                {isGroupEdit
                  ? 'Ajustes del grupo'
                  : showFacialOpts
                    ? 'Reglas del rostro'
                    : showNeckOpts
                      ? 'Opciones de Cuello'
                      : showGroupTorsoShadow
                        ? 'Opciones de Torso'
                        : 'Física en vivo'}
              </span>
              {isGroupEdit && (
                <span className="text-[11px] text-md-on-surface-variant">Grupo</span>
              )}
            </div>

            {showFacialOpts && onUpdateFacialRigRules && (
              <div className="space-y-2.5 pt-1 border-t border-md-outline-variant/60 first:pt-0 first:border-t-0">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-md-on-surface-variant block">
                    Pivote de inclinación de cejas
                  </span>
                  <M3SegmentedBar
                    size="sm"
                    value={resolveEffectiveBrowPivot(rigDefinition, expr)}
                    onChange={(pv) => onUpdateFacialRigRules({ browPivot: pv as 'center' | 'inner' })}
                    options={[
                      { id: 'center', label: 'Centro' },
                      { id: 'inner', label: 'Interno (nariz)' },
                    ]}
                  />
                </div>
                <M3Switch
                  checked={resolveEffectiveClipPupils(rigDefinition, expr)}
                  onChange={(checked) => onUpdateFacialRigRules({ clipPupils: checked })}
                  label="Recortar pupilas en el ojo"
                />
              </div>
            )}

            {showNeckOpts && onUpdateShadowRigRules && (
              <M3Switch
                checked={resolveEffectiveShadowFollow(rigDefinition, expr)}
                onChange={(checked) => onUpdateShadowRigRules({ neckShadowFollowHead: checked })}
                label="Sombra del cuello sigue la cabeza"
              />
            )}

            {showGroupShirtParallax && (
              <div className="space-y-1.5 pt-2 border-t border-md-outline-variant/60 first:pt-0 first:border-t-0">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-md-on-surface">
                    {collarIsVertical ? 'Paralaje Y del cuello' : 'Paralaje X del cuello'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono tabular-nums text-md-primary font-medium">
                      {collarParallaxPx > 0 ? `+${collarParallaxPx}` : collarParallaxPx}px
                    </span>
                    {Math.abs(collarParallaxPx) > 0.1 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateTransform(
                            collarAxis,
                            extreme,
                            'shirtBack',
                            collarIsVertical
                              ? { dy: Math.round(collarFrontT.dy * 100) / 100 }
                              : { dx: Math.round(collarFrontT.dx * 100) / 100 }
                          )
                        }
                        className="text-[11px] font-medium text-md-primary hover:underline cursor-pointer"
                      >
                        0px
                      </button>
                    )}
                  </div>
                </div>
                <M3SliderTrack
                  min={-35}
                  max={35}
                  step={0.5}
                  value={collarParallaxPx}
                  neutralValue={0}
                  onChange={(offset) =>
                    onUpdateTransform(
                      collarAxis,
                      extreme,
                      'shirtBack',
                      collarIsVertical
                        ? { dy: Math.round((collarFrontT.dy + offset) * 100) / 100 }
                        : { dx: Math.round((collarFrontT.dx + offset) * 100) / 100 }
                    )
                  }
                  onReset={() =>
                    onUpdateTransform(
                      collarAxis,
                      extreme,
                      'shirtBack',
                      collarIsVertical
                        ? { dy: Math.round(collarFrontT.dy * 100) / 100 }
                        : { dx: Math.round(collarFrontT.dx * 100) / 100 }
                    )
                  }
                />
              </div>
            )}

            {showGroupTorsoShadow && (
              <div className="space-y-3 pt-2 border-t border-md-outline-variant/60 first:pt-0 first:border-t-0">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-md-on-surface">
                      {collarIsVertical ? 'Sombra del torso (Y)' : 'Sombra del torso (X)'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono tabular-nums text-md-primary font-medium">
                        {torsoShadowOffsetPx > 0 ? `+${torsoShadowOffsetPx}` : torsoShadowOffsetPx}px
                      </span>
                      {Math.abs(torsoShadowOffsetPx) > 0.1 && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTransform(
                              collarAxis,
                              extreme,
                              'torsoShadow',
                              collarIsVertical ? { dy: 0 } : { dx: 0 }
                            )
                          }
                          className="text-[11px] font-medium text-md-primary hover:underline cursor-pointer"
                        >
                          0px
                        </button>
                      )}
                    </div>
                  </div>
                  <M3SliderTrack
                    min={-80}
                    max={80}
                    step={0.5}
                    value={torsoShadowOffsetPx}
                    neutralValue={0}
                    onChange={(offset) =>
                      onUpdateTransform(
                        collarAxis,
                        extreme,
                        'torsoShadow',
                        collarIsVertical ? { dy: offset } : { dx: offset }
                      )
                    }
                    onReset={() =>
                      onUpdateTransform(
                        collarAxis,
                        extreme,
                        'torsoShadow',
                        collarIsVertical ? { dy: 0 } : { dx: 0 }
                      )
                    }
                  />
                </div>

                {onUpdateShadowRigRules && (() => {
                  const effTsh = resolveEffectiveTorsoShadowOffsetX(rigDefinition, expr, expr.ang) ?? 0;
                  const viewManual = rigDefinition?.shadowRigRules?.torsoShadowOffsetXByView?.[expr.ang];
                  const hasManual = viewManual != null;
                  return (
                    <div className="space-y-1.5 pt-2 border-t border-md-outline-variant/60">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-md-on-surface-variant">
                          Posición X de sombra (vista)
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono tabular-nums text-md-on-surface">
                            {effTsh > 0 ? `+${effTsh}` : effTsh}px
                            {!hasManual ? ' (auto)' : ''}
                          </span>
                          {hasManual && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateShadowRigRules({
                                  torsoShadowOffsetXByView: { [expr.ang]: null },
                                })
                              }
                              className="text-[11px] font-medium text-md-primary hover:underline cursor-pointer"
                            >
                              Auto
                            </button>
                          )}
                        </div>
                      </div>
                      <M3SliderTrack
                        min={-180}
                        max={180}
                        step={1}
                        value={effTsh}
                        neutralValue={0}
                        onChange={(val) =>
                          onUpdateShadowRigRules({
                            torsoShadowOffsetXByView: { [expr.ang]: val },
                          })
                        }
                        onReset={() =>
                          onUpdateShadowRigRules({
                            torsoShadowOffsetXByView: { [expr.ang]: null },
                          })
                        }
                      />
                    </div>
                  );
                })()}
              </div>
            )}

            {showBodyPitchCervical && extreme !== 'zero' && onUpdateBodyPitchCervical && (
              <div className="space-y-2.5 pt-2 border-t border-md-outline-variant/60 first:pt-0 first:border-t-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-md-on-surface">
                    Ajuste cervical ({extreme === 'plus1' ? '+1 adelante' : '−1 atrás'})
                  </span>
                  {(Math.abs(cervicalDx) > 0.1 || Math.abs(cervicalDy) > 0.1 || cervicalScaleY !== 100) && (
                    <button
                      type="button"
                      onClick={() => onUpdateBodyPitchCervical(extreme, { dx: 0, dy: 0, scaleY: 1 })}
                      className="text-[11px] font-medium text-md-primary hover:underline cursor-pointer"
                    >
                      Reiniciar
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-md-on-surface-variant leading-snug">
                  Mueve cuello y cabeza juntos sin afectar sus poses independientes.
                </p>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-md-on-surface">Posición Y (cuello + cabeza)</span>
                    <span className="font-mono tabular-nums text-md-primary font-medium">
                      {cervicalDy > 0 ? `+${cervicalDy}` : cervicalDy}px
                    </span>
                  </div>
                  <M3SliderTrack
                    min={CERVICAL_PITCH_LIMITS.dyMin}
                    max={CERVICAL_PITCH_LIMITS.dyMax}
                    step={0.5}
                    value={cervicalDy}
                    neutralValue={0}
                    onChange={(dy) => onUpdateBodyPitchCervical(extreme, { dy })}
                    onReset={() => onUpdateBodyPitchCervical(extreme, { dy: 0 })}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-md-on-surface">Alto del cuello</span>
                    <span className="font-mono tabular-nums text-md-primary font-medium">{cervicalScaleY}%</span>
                  </div>
                  <M3SliderTrack
                    min={Math.round(CERVICAL_PITCH_LIMITS.scaleYMin * 100)}
                    max={Math.round(CERVICAL_PITCH_LIMITS.scaleYMax * 100)}
                    step={1}
                    value={cervicalScaleY}
                    neutralValue={100}
                    onChange={(val) => onUpdateBodyPitchCervical(extreme, { scaleY: val / 100 })}
                    onReset={() => onUpdateBodyPitchCervical(extreme, { scaleY: 1 })}
                  />
                </div>
                <div className="pt-1 border-t border-md-outline-variant/60">
                  <button
                    type="button"
                    onClick={() => setCervicalFineOpen((v) => !v)}
                    className="w-full flex items-center justify-between gap-2 py-1 text-[11px] font-medium text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                  >
                    <span className="flex items-center gap-1">
                      {cervicalFineOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      <span>Ajuste fino horizontal</span>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-md-primary">
                      {Math.abs(cervicalDx) > 0.1 ? `${cervicalDx > 0 ? `+${cervicalDx}` : cervicalDx}px` : '0px'}
                    </span>
                  </button>
                  {cervicalFineOpen && (
                    <div className="space-y-1.5 pt-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-md-on-surface">Posición X (cuello + cabeza)</span>
                        <span className="font-mono tabular-nums text-md-primary font-medium">
                          {cervicalDx > 0 ? `+${cervicalDx}` : cervicalDx}px
                        </span>
                      </div>
                      <M3SliderTrack
                        min={CERVICAL_PITCH_LIMITS.dxMin}
                        max={CERVICAL_PITCH_LIMITS.dxMax}
                        step={0.5}
                        value={cervicalDx}
                        neutralValue={0}
                        onChange={(dx) => onUpdateBodyPitchCervical(extreme, { dx })}
                        onReset={() => onUpdateBodyPitchCervical(extreme, { dx: 0 })}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {hasPhysicsShortcut && onJumpToPhysicsTab && (
              <button
                type="button"
                onClick={onJumpToPhysicsTab}
                className="w-full py-2 px-3.5 text-xs font-medium rounded-full bg-md-secondary-container text-md-on-secondary-container hover:brightness-95 dark:hover:brightness-110 transition-all cursor-pointer flex items-center justify-between"
              >
                <span>Probar física en vivo</span>
                <span className="text-[11px] opacity-85">Actuación → En Vivo →</span>
              </button>
            )}
          </div>
        );
      })()}

      {/* Configurable Parent-Child Hierarchy */}
      {onUpdateParentRule && !isGenericMultiSelect && !isNeckInBodyAxis && !isEditingForearmSegment && (
        <div className="p-3 rounded-2xl bg-md-surface-low md-elevation-1 space-y-3">
          {(() => {
            const effMap = resolveEffectiveParentMap(rigDefinition, ang, customSlots);
            const curRule = effMap[effectiveSlot] || {
              parentSlotId: 'root',
              inheritance: { inheritPosition: true, inheritRotation: true, inheritScale: false },
              socket: { mode: 'auto' },
            };
            const parentOpts = getAssignableParentOptions(effMap, effectiveSlot, customSlots);
            const hasGlobalOverride = hasGlobalParentOverride(rigDefinition, effectiveSlot);
            const hasViewOverride = hasViewParentOverride(rigDefinition, ang, effectiveSlot);
            const isOverridden = hasCustomParentOverride(rigDefinition, ang, effectiveSlot);
            const isAdditive = rigDefinition?.hierarchyCompensation !== 'socket_deltas_only';
            const canResetCurrentScope =
              hierarchyScope === 'view' ? hasViewOverride : hasGlobalOverride;
            const socketMode = curRule.socket?.mode === 'manual' ? 'manual' : 'auto';
            const anchorNorm = curRule.socket?.parentAnchorNorm || { x: 0.5, y: 0.5 };
            const anchorXPct = Math.round(anchorNorm.x * 100);
            const anchorYPct = Math.round(anchorNorm.y * 100);

            const applyRule = (nextRule: SlotParentRule) => {
              onUpdateParentRule(effectiveSlot, nextRule, hierarchyScope);
            };

            return (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-medium text-md-on-surface whitespace-nowrap">
                      Jerarquía Padre–Hijo
                    </span>
                    <InfoTip
                      title="Jerarquía Padre–Hijo"
                      text="Define qué capa sigue esta pieza (en todas las vistas o solo en la actual)."
                    />
                    <span className="text-[11px] text-md-on-surface-variant truncate">
                      ·{' '}
                      {hasViewOverride
                        ? HEAD_ANGLE_LABELS[ang]
                        : isOverridden
                          ? 'Global'
                          : 'Auto'}
                    </span>
                  </div>
                  {canResetCurrentScope && (
                    <button
                      type="button"
                      onClick={() => onUpdateParentRule(effectiveSlot, null, hierarchyScope)}
                      className="text-[11px] font-medium text-md-primary hover:underline transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {hierarchyScope === 'view' ? 'Quitar vista' : 'Restaurar'}
                    </button>
                  )}
                </div>

                {/* Scope selector: Global vs Current View */}
                <M3SegmentedBar
                  size="sm"
                  value={hierarchyScope}
                  onChange={(sc) => setHierarchyScope(sc as 'global' | 'view')}
                  options={[
                    { id: 'global', label: 'Todas las vistas' },
                    {
                      id: 'view',
                      label: `Solo ${HEAD_ANGLE_LABELS[ang]}${hasViewOverride ? ' *' : ''}`,
                    },
                  ]}
                />

                <div className="flex items-center gap-2">
                  <label
                    htmlFor="slot-parent-select"
                    className="text-xs text-md-on-surface-variant shrink-0"
                  >
                    Padre:
                  </label>
                  <select
                    id="slot-parent-select"
                    value={curRule.parentSlotId}
                    onChange={(e) =>
                      applyRule({
                        ...curRule,
                        parentSlotId: e.target.value as RigSlotId | 'root',
                      })
                    }
                    className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant/70 rounded-xl text-md-on-surface focus:outline-none focus:border-md-primary"
                  >
                    {parentOpts.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {curRule.parentSlotId !== 'root' && (
                  <>
                    <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                      {(
                        [
                          ['inheritPosition', 'Posición'],
                          ['inheritRotation', 'Rotación'],
                          ['inheritScale', 'Escala'],
                        ] as const
                      ).map(([flag, lbl]) => {
                        const checked = curRule.inheritance[flag];
                        return (
                          <button
                            key={flag}
                            type="button"
                            onClick={() =>
                              applyRule({
                                ...curRule,
                                inheritance: {
                                  ...curRule.inheritance,
                                  [flag]: !checked,
                                },
                              })
                            }
                            aria-pressed={checked}
                            className={`flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-medium rounded-full transition-colors cursor-pointer select-none ${
                              checked
                                ? 'bg-md-secondary-container text-md-on-secondary-container'
                                : 'bg-md-surface-lowest border border-md-outline-variant/60 text-md-on-surface-variant hover:text-md-on-surface'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3 shrink-0" />}
                            <span>{lbl}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Socket Anchor Config (Auto vs Manual) */}
                    <div className="pt-2.5 border-t border-md-outline-variant/60 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs text-md-on-surface whitespace-nowrap">
                          Anclaje
                          <InfoTip
                            title="Anclaje"
                            text="Auto pivota desde el centro del padre. Manual fija un punto X/Y exacto dentro de la silueta del padre."
                          />
                        </span>
                        <div className="w-[152px]">
                          <M3SegmentedBar
                            size="sm"
                            value={socketMode}
                            onChange={(m) =>
                              applyRule({
                                ...curRule,
                                socket:
                                  m === 'auto'
                                    ? { mode: 'auto' }
                                    : { mode: 'manual', parentAnchorNorm: { ...anchorNorm } },
                              })
                            }
                            options={[
                              { id: 'auto', label: 'Auto' },
                              { id: 'manual', label: 'Manual' },
                            ]}
                          />
                        </div>
                      </div>

                      {socketMode === 'manual' && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                            {(
                              [
                                ['Sup', 0.5, 0.1],
                                ['Centro', 0.5, 0.5],
                                ['Inf', 0.5, 0.9],
                                ['Izq', 0.15, 0.5],
                                ['Der', 0.85, 0.5],
                              ] as const
                            ).map(([lbl, px, py]) => (
                              <button
                                key={lbl}
                                type="button"
                                onClick={() =>
                                  applyRule({
                                    ...curRule,
                                    socket: {
                                      mode: 'manual',
                                      parentAnchorNorm: { x: px, y: py },
                                    },
                                  })
                                }
                                className="py-1 text-[11px] font-medium rounded-full bg-md-surface-lowest hover:bg-md-secondary-container text-md-on-surface hover:text-md-on-secondary-container border border-md-outline-variant/60 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-md-on-surface-variant">Ancla X en padre</span>
                              <span className="font-mono tabular-nums text-md-primary font-medium">
                                {anchorXPct}%
                              </span>
                            </div>
                            <M3SliderTrack
                              min={0}
                              max={100}
                              step={1}
                              value={anchorXPct}
                              neutralValue={50}
                              onChange={(val) =>
                                applyRule({
                                  ...curRule,
                                  socket: {
                                    mode: 'manual',
                                    parentAnchorNorm: { x: val / 100, y: anchorNorm.y },
                                  },
                                })
                              }
                              onReset={() =>
                                applyRule({
                                  ...curRule,
                                  socket: {
                                    mode: 'manual',
                                    parentAnchorNorm: { x: 0.5, y: anchorNorm.y },
                                  },
                                })
                              }
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-md-on-surface-variant">Ancla Y en padre</span>
                              <span className="font-mono tabular-nums text-md-primary font-medium">
                                {anchorYPct}%
                              </span>
                            </div>
                            <M3SliderTrack
                              min={0}
                              max={100}
                              step={1}
                              value={anchorYPct}
                              neutralValue={50}
                              onChange={(val) =>
                                applyRule({
                                  ...curRule,
                                  socket: {
                                    mode: 'manual',
                                    parentAnchorNorm: { x: anchorNorm.x, y: val / 100 },
                                  },
                                })
                              }
                              onReset={() =>
                                applyRule({
                                  ...curRule,
                                  socket: {
                                    mode: 'manual',
                                    parentAnchorNorm: { x: anchorNorm.x, y: 0.5 },
                                  },
                                })
                              }
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {onUpdateHierarchyMode && (
                  <div className="pt-2 border-t border-md-outline-variant/60 flex items-center justify-between gap-2">
                    <M3Switch
                      checked={isAdditive}
                      onChange={(checked) =>
                        onUpdateHierarchyMode(
                          checked ? 'additive_from_bind' : 'socket_deltas_only'
                        )
                      }
                      label="Heredar poses ±1 del padre"
                    />
                    <InfoTip
                      title="Heredar poses ±1 del padre"
                      text="Activo: los hijos suman los extremos −1/+1 del padre. Desactivado: solo heredan Pose 0, squash y anclajes."
                    />
                  </div>
                )}

                {onUpdateClipToHeadBase &&
                  (effectiveSlot === 'faceHair' || effectiveSlot === 'mole') && (
                    <div className="pt-2 border-t border-md-outline-variant/60 flex items-center justify-between gap-2">
                      <M3Switch
                        checked={
                          effectiveSlot === 'faceHair'
                            ? rigDefinition?.clipToHeadBase?.faceHair ?? true
                            : rigDefinition?.clipToHeadBase?.mole ?? false
                        }
                        onChange={(checked) =>
                          onUpdateClipToHeadBase(
                            effectiveSlot as 'faceHair' | 'mole',
                            checked
                          )
                        }
                        label="Recortar a Cabeza Base"
                      />
                      <InfoTip
                        title="Recortar a Cabeza Base"
                        text="Usa la cabeza como máscara para evitar que sobresalga del contorno en 3/4. Desactívalo en barbas largas."
                      />
                    </div>
                  )}
              </>
            );
          })()}
        </div>
      )}

      {!isGenericMultiSelect && !isNeckInBodyAxis && !(isArmSlot && activeArmPoseInfo?.isSplit && activeArmEditTarget === 'forearm') && (
        <>
          {/* 9-Point Pivot Anchor */}
          <div className="space-y-2 pb-3.5 border-b border-md-outline-variant/60">
            <div className="text-xs font-medium text-md-on-surface">Pivote de transformación</div>
            <Pivot9Selector
              value={currentTransform.pivot9}
              onChange={(pivot9) => update({ pivot9 })}
            />
          </div>

          {/* Translation, Scale, Rotation Sliders (Strict Non-Destructive Axis Filter on -1/+1) */}
          <div className="space-y-3.5 pb-3.5 border-b border-md-outline-variant/60">
            {(isHorizontalAxis || extreme === 'zero') && (
              <>
                <SliderRow
                  label="Posición X"
                  value={currentTransform.dx}
                  min={-90}
                  max={90}
                  step={0.5}
                  unit="px"
                  neutralValue={0}
                  onChange={(dx) => update({ dx })}
                  comparison={
                    compareEnabled
                      ? buildSlotSliderComparison({
                          id: `pc:${effectiveSlot}:dx`,
                          label: `${getSlotMeta(effectiveSlot, customSlots, ang).label.split(' (')[0]} · Posición X`,
                          slot: effectiveSlot,
                          field: 'dx',
                          activeAng: ang,
                          refAng: referenceAng,
                          studioAxis: axis === 'pitch' || axis === 'bodyPitch' ? 'pitch' : 'yaw',
                          extreme,
                          profile,
                          currentDisplayVal: currentTransform.dx,
                          min: -90,
                          max: 90,
                          unit: 'px',
                          capabilities,
                          bundle,
                          onApplyRaw: (dx) => update({ dx }),
                        })
                      : undefined
                  }
                />
                <SliderRow
                  label={
                    unifiedPair && !unifiedPair.shareHorizontalScale
                      ? 'Ancho Frontal'
                      : effectiveSlot === 'farEye' || effectiveSlot === 'farBrow'
                        ? ang === 'fr'
                          ? 'Ancho Derecho'
                          : 'Ancho Lejano'
                        : 'Ancho'
                  }
                  value={currentTransform.scaleX}
                  min={0.55}
                  max={1.45}
                  step={0.005}
                  unit="%"
                  neutralValue={1}
                  displayValue={(currentTransform.scaleX * 100).toFixed(1)}
                  onChange={(scaleX) => update({ scaleX })}
                  comparison={
                    compareEnabled
                      ? buildSlotSliderComparison({
                          id: `pc:${effectiveSlot}:sx`,
                          label: `${getSlotMeta(effectiveSlot, customSlots, ang).label.split(' (')[0]} · Ancho`,
                          slot: effectiveSlot,
                          field: 'scaleX',
                          activeAng: ang,
                          refAng: referenceAng,
                          studioAxis: axis === 'pitch' || axis === 'bodyPitch' ? 'pitch' : 'yaw',
                          extreme,
                          profile,
                          currentDisplayVal: currentTransform.scaleX * 100,
                          min: 0.55,
                          max: 1.45,
                          unit: '%',
                          capabilities,
                          bundle,
                          onApplyRaw: (scaleX) => update({ scaleX }),
                        })
                      : undefined
                  }
                />
              </>
            )}

            {(isVerticalAxis || extreme === 'zero') && (
              <>
                <SliderRow
                  label="Posición Y"
                  value={currentTransform.dy}
                  min={-90}
                  max={90}
                  step={0.5}
                  unit="px"
                  neutralValue={0}
                  onChange={(dy) => update({ dy })}
                  comparison={
                    compareEnabled
                      ? buildSlotSliderComparison({
                          id: `pc:${effectiveSlot}:dy`,
                          label: `${getSlotMeta(effectiveSlot, customSlots, ang).label.split(' (')[0]} · Posición Y`,
                          slot: effectiveSlot,
                          field: 'dy',
                          activeAng: ang,
                          refAng: referenceAng,
                          studioAxis: axis === 'pitch' || axis === 'bodyPitch' ? 'pitch' : 'yaw',
                          extreme,
                          profile,
                          currentDisplayVal: currentTransform.dy,
                          min: -90,
                          max: 90,
                          unit: 'px',
                          capabilities,
                          bundle,
                          onApplyRaw: (dy) => update({ dy }),
                        })
                      : undefined
                  }
                />
                <SliderRow
                  label="Alto"
                  value={currentTransform.scaleY}
                  min={0.7}
                  max={1.3}
                  step={0.005}
                  unit="%"
                  neutralValue={1}
                  displayValue={(currentTransform.scaleY * 100).toFixed(1)}
                  onChange={(scaleY) => update({ scaleY })}
                  comparison={
                    compareEnabled
                      ? buildSlotSliderComparison({
                          id: `pc:${effectiveSlot}:sy`,
                          label: `${getSlotMeta(effectiveSlot, customSlots, ang).label.split(' (')[0]} · Alto`,
                          slot: effectiveSlot,
                          field: 'scaleY',
                          activeAng: ang,
                          refAng: referenceAng,
                          studioAxis: axis === 'pitch' || axis === 'bodyPitch' ? 'pitch' : 'yaw',
                          extreme,
                          profile,
                          currentDisplayVal: currentTransform.scaleY * 100,
                          min: 0.7,
                          max: 1.3,
                          unit: '%',
                          capabilities,
                          bundle,
                          onApplyRaw: (scaleY) => update({ scaleY }),
                        })
                      : undefined
                  }
                />
              </>
            )}

            <SliderRow
              label={isArmSlot && isVerticalAxis ? 'Rotación hombro' : 'Rotación'}
              value={currentTransform.rotation}
              min={-25}
              max={25}
              step={0.2}
              unit="°"
              neutralValue={0}
              onChange={(rotation) => update({ rotation })}
              comparison={
                compareEnabled
                  ? buildSlotSliderComparison({
                      id: `pc:${effectiveSlot}:rot`,
                      label: `${getSlotMeta(effectiveSlot, customSlots, ang).label.split(' (')[0]} · Rotación`,
                      slot: effectiveSlot,
                      field: 'rotation',
                      activeAng: ang,
                      refAng: referenceAng,
                      studioAxis: axis === 'pitch' || axis === 'bodyPitch' ? 'pitch' : 'yaw',
                      extreme,
                      profile,
                      currentDisplayVal: currentTransform.rotation,
                      min: -25,
                      max: 25,
                      unit: '°',
                      capabilities,
                      bundle,
                      onApplyRaw: (rotation) => update({ rotation }),
                    })
                  : undefined
              }
            />
          </div>
        </>
      )}

      {!isGenericMultiSelect && !isNeckInBodyAxis && !isEditingForearmSegment && (
        <>
          {/* Interpolation Curve */}
          <div className="space-y-2.5 pb-3.5 border-b border-md-outline-variant/60">
            {extreme === 'zero' ? (
              <div className="text-[11px] text-md-on-tertiary-container bg-md-tertiary-container rounded-2xl px-3.5 py-2.5 leading-relaxed">
                Pose neutra (<span className="font-mono font-semibold">0</span>). Los extremos −1 y +1 parten desde este ajuste.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1 text-xs font-medium text-md-on-surface" htmlFor="interp-curve-select">
                    <span>Curva ({extreme === 'plus1' ? '+1' : '−1'})</span>
                    <InfoTip
                      title="Curva de Interpolación"
                      text="Smoothstep simula giro cilíndrico 2.5D; Lineal avanza uniforme; Ease Out acelera al inicio; Dos etapas permite ajustar el punto medio."
                    />
                  </label>
                  <select
                    id="interp-curve-select"
                    value={currentTransform.curve}
                    onChange={(e) => update({ curve: e.target.value as InterpCurve })}
                    className="px-3 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant/70 rounded-xl text-md-on-surface focus:outline-none focus:border-md-primary"
                  >
                    <option value="smoothstep">Suave (Smoothstep)</option>
                    <option value="linear">Lineal</option>
                    <option value="easeOut">Ease Out</option>
                    <option value="twoStage">Dos etapas</option>
                  </select>
                </div>

                {currentTransform.curve === 'twoStage' && (
                  <SliderRow
                    label="Punto medio (0.5)"
                    value={currentTransform.midRatio}
                    min={0.1}
                    max={0.9}
                    step={0.05}
                    unit="%"
                    neutralValue={0.5}
                    displayValue={(currentTransform.midRatio * 100).toFixed(0)}
                    onChange={(midRatio) => update({ midRatio })}
                  />
                )}
              </>
            )}
          </div>

          {/* Layer PNG Swap / Cross-view Share */}
          {!unifiedPair && layerMapping && (onReplaceLayerPng || onOpenLayerPicker) && (
            <div className="p-3 rounded-2xl bg-md-surface-low md-elevation-1 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-md-on-surface truncate">
                  Imagen de capa
                </span>
                <span className="text-[11px] text-md-on-surface-variant shrink-0">
                  {layerMapping.node
                    ? layerMapping.node.provenance === 'mirrored'
                      ? 'Espejada'
                      : layerMapping.node.provenance === 'png_custom'
                        ? 'PNG propio'
                        : layerMapping.node.provenance === 'shared'
                          ? layerMapping.edited
                            ? 'Compartida · Editada'
                            : 'Compartida'
                          : 'Propia'
                    : 'Sin capa'}
                </span>
              </div>

              <div title={layerMapping.overrideKey} className="text-[11px] text-md-on-surface-variant truncate">
                Capa:{' '}
                <span className="text-md-on-surface font-medium">{layerMapping.targetLabel}</span>
              </div>

              {onReplaceLayerPng && (
                <>
                  <input
                    ref={layerPngInputRef}
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onReplaceLayerPng(f);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => layerPngInputRef.current?.click()}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-full border border-md-outline-variant/70 bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-md-primary shrink-0" />
                      <span>
                        {layerMapping.node ? 'Reemplazar PNG' : 'Añadir PNG'}
                      </span>
                    </button>
                    {layerMapping.override && onRestoreLayerOrigin && (
                      <button
                        type="button"
                        onClick={onRestoreLayerOrigin}
                        title="Restaurar capa original del PSD"
                        className="w-8 h-8 flex items-center justify-center rounded-full bg-md-warning-container hover:brightness-95 text-md-on-warning-container cursor-pointer shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </>
              )}

              {onOpenLayerPicker && (
                <button
                  type="button"
                  onClick={onOpenLayerPicker}
                  className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] bg-md-surface-lowest hover:bg-md-surface-high border border-md-outline-variant/70 rounded-full text-md-on-surface cursor-pointer"
                  title="Abrir selector visual de capas del PSD o subir PNG"
                >
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    <Layers className="w-3.5 h-3.5 text-md-primary shrink-0" />
                    <span className="truncate">
                      {layerMapping.override?.sourceRawPath
                        ? layerMapping.override.sourceRawPath
                        : 'Compartir desde otra vista…'}
                    </span>
                  </span>
                  <span className="text-[11px] font-medium text-md-primary shrink-0">Elegir</span>
                </button>
              )}
            </div>
          )}

          {/* Technical Rigging Note for JSON (collapsed by default) */}
          <div className="pt-1.5 border-t border-md-outline-variant/60">
            <button
              type="button"
              onClick={() => setNoteOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 py-1.5 text-xs font-medium text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                {noteOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                <span>Nota técnica</span>
              </span>
              {currentTransform.note?.trim() && (
                <span className="text-[11px] text-md-primary">Guardada</span>
              )}
            </button>
            {noteOpen && (
              <textarea
                id="slot-rig-note"
                rows={2}
                value={currentTransform.note || ''}
                placeholder={meta.tip}
                onChange={(e) => update({ note: e.target.value })}
                className="mt-1.5 w-full px-3 py-2 text-xs bg-md-surface-lowest border border-md-outline-variant/70 rounded-xl text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary resize-none"
              />
            )}
          </div>
        </>
      )}

      {/* Bridge Poses for Limited Animation View Transitions */}
      {onUpdateBridgePoses && (() => {
        const pairs = listBridgePosePairsForCapabilities(capabilities);
        if (pairs.length === 0) return null;
        const currentMap = rigDefinition?.bridgePoses || {};
        const customCount = pairs.filter((p) => {
          const m = currentMap[p.pairKey]?.mode;
          return m === 'custom' || m === 'off';
        }).length;

        const updatePairConfig = (pairKey: string, cfg: BridgePoseConfig | null) => {
          const next = { ...currentMap };
          if (!cfg || cfg.mode === 'auto') {
            delete next[pairKey];
          } else {
            next[pairKey] = cfg;
          }
          onUpdateBridgePoses(next);
        };

        return (
          <div className="pt-3 border-t border-md-outline-variant/60">
            <button
              type="button"
              onClick={() => setBridgePosesOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 py-1.5 text-xs text-md-on-surface hover:text-md-primary cursor-pointer"
            >
              <span className="flex items-center gap-1.5 font-medium">
                {bridgePosesOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-md-on-surface-variant" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-md-on-surface-variant" />
                )}
                <span>Poses puente entre vistas</span>
                <InfoTip
                  title="Poses puente (Animación Limitada)"
                  text="En Escenas con estilo Limitada (2s/3s), inserta un frame intermedio breve al cambiar entre vistas (p. ej. Frontal → 3/4) para suavizar el corte sin interpolar todo el camino."
                />
              </span>
              <span className="text-[11px] font-mono tabular-nums text-md-on-surface-variant">
                {customCount > 0 ? `${customCount} config.` : `${pairs.length} pares`}
              </span>
            </button>

            {bridgePosesOpen && (
              <div className="mt-2 space-y-2.5">
                <p className="text-[11px] text-md-on-surface-variant leading-snug">
                  Define el dibujo intermedio al cambiar de vista en animación Limitada. En{' '}
                  <span className="text-md-on-surface font-medium">Automático</span>, el eje{' '}
                  <span className="text-md-on-surface font-medium">Pitch</span> de la escena se conserva durante el giro.
                </p>

                <div className="space-y-2.5">
                  {pairs.map(({ from, to, pairKey }) => {
                    const entry = currentMap[pairKey];
                    const mode: BridgePoseConfig['mode'] = entry?.mode || 'auto';
                    const previewFlip = Boolean(expr?.flipX);
                    const resolved = resolveBridgePoseForTransition(
                      from,
                      from === 'fr' ? false : previewFlip,
                      to,
                      to === 'fr' ? false : previewFlip,
                      rigDefinition,
                      capabilities
                    );
                    const customYaw = entry?.yaw ?? resolved?.yaw ?? (previewFlip ? 1 : -1);
                    const customBodyTurn =
                      entry?.bodyTurn ?? resolved?.bodyTurn ?? (previewFlip ? 1 : -1);
                    const customPitch = entry?.pitch;
                    const customBodyPitch = entry?.bodyPitch;

                    return (
                      <div
                        key={pairKey}
                        className="p-3 rounded-2xl bg-md-surface-low md-elevation-1 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-md-on-surface truncate">
                            {HEAD_ANGLE_LABELS[from]} → {HEAD_ANGLE_LABELS[to]}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {onChangeExpr && resolved && (
                              <button
                                type="button"
                                onClick={() =>
                                  onChangeExpr({
                                    ang: resolved.ang,
                                    flipX: resolved.flipX,
                                    yaw: resolved.yaw,
                                    bodyTurn: resolved.bodyTurn,
                                    ...(typeof resolved.pitch === 'number'
                                      ? { pitch: resolved.pitch }
                                      : {}),
                                    ...(typeof resolved.bodyPitch === 'number'
                                      ? { bodyPitch: resolved.bodyPitch }
                                      : {}),
                                  })
                                }
                                title="Previsualizar esta pose puente en el lienzo"
                                className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-full bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 text-md-on-secondary-container cursor-pointer transition-all"
                              >
                                <Eye className="w-3 h-3" />
                                Ver
                              </button>
                            )}
                          </div>
                        </div>

                        <M3SegmentedBar<BridgePoseConfig['mode']>
                          size="sm"
                          value={mode}
                          onChange={(opt) => {
                            if (opt === 'auto') {
                              updatePairConfig(pairKey, null);
                            } else if (opt === 'off') {
                              updatePairConfig(pairKey, { mode: 'off' });
                            } else {
                              updatePairConfig(pairKey, {
                                mode: 'custom',
                                yaw: customYaw,
                                bodyTurn: customBodyTurn,
                                ...(typeof customPitch === 'number' ? { pitch: customPitch } : {}),
                                ...(typeof customBodyPitch === 'number'
                                  ? { bodyPitch: customBodyPitch }
                                  : {}),
                              });
                            }
                          }}
                          options={[
                            { id: 'auto', label: 'Automático', activeTone: 'primary' },
                            { id: 'custom', label: 'Personalizado', activeTone: 'primary' },
                            { id: 'off', label: 'Desactivado', activeTone: 'secondary' },
                          ]}
                        />

                        {mode === 'auto' && resolved && (
                          <div className="text-[11px] text-md-on-surface-variant font-mono tabular-nums">
                            {HEAD_ANGLE_LABELS[resolved.ang]} · Yaw{' '}
                            {resolved.yaw > 0 ? `+${resolved.yaw.toFixed(2)}` : resolved.yaw.toFixed(2)}{' '}
                            · Cuerpo{' '}
                            {resolved.bodyTurn > 0
                              ? `+${resolved.bodyTurn.toFixed(2)}`
                              : resolved.bodyTurn.toFixed(2)}
                          </div>
                        )}

                        {mode === 'off' && (
                          <div className="text-[11px] text-md-on-surface-variant">
                            Corte directo sin dibujo intermedio.
                          </div>
                        )}

                        {mode === 'custom' && (
                          <div className="space-y-2.5 pt-2 border-t border-md-outline-variant/60">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-md-on-surface font-medium">Giro cabeza (Yaw)</span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updatePairConfig(pairKey, {
                                        mode: 'custom',
                                        yaw: -1,
                                        bodyTurn: customBodyTurn,
                                        ...(typeof customPitch === 'number' ? { pitch: customPitch } : {}),
                                        ...(typeof customBodyPitch === 'number'
                                          ? { bodyPitch: customBodyPitch }
                                          : {}),
                                      })
                                    }
                                    className="px-2 py-0.5 text-[11px] font-mono rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer transition-colors"
                                  >
                                    −1
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updatePairConfig(pairKey, {
                                        mode: 'custom',
                                        yaw: 1,
                                        bodyTurn: customBodyTurn,
                                        ...(typeof customPitch === 'number' ? { pitch: customPitch } : {}),
                                        ...(typeof customBodyPitch === 'number'
                                          ? { bodyPitch: customBodyPitch }
                                          : {}),
                                      })
                                    }
                                    className="px-2 py-0.5 text-[11px] font-mono rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer transition-colors"
                                  >
                                    +1
                                  </button>
                                  <span className="font-mono tabular-nums text-md-primary w-11 text-right">
                                    {customYaw > 0 ? `+${customYaw.toFixed(2)}` : customYaw.toFixed(2)}
                                  </span>
                                </div>
                              </div>
                              <M3SliderTrack
                                value={customYaw}
                                min={-1}
                                max={1}
                                step={0.05}
                                neutralValue={0}
                                defaultValue={0}
                                ariaLabel="Giro cabeza en puente"
                                onChange={(val) =>
                                  updatePairConfig(pairKey, {
                                    mode: 'custom',
                                    yaw: val,
                                    bodyTurn: customBodyTurn,
                                    ...(typeof customPitch === 'number' ? { pitch: customPitch } : {}),
                                    ...(typeof customBodyPitch === 'number'
                                      ? { bodyPitch: customBodyPitch }
                                      : {}),
                                  })
                                }
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-md-on-surface font-medium">Giro cuerpo</span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updatePairConfig(pairKey, {
                                        mode: 'custom',
                                        yaw: customYaw,
                                        bodyTurn: -1,
                                        ...(typeof customPitch === 'number' ? { pitch: customPitch } : {}),
                                        ...(typeof customBodyPitch === 'number'
                                          ? { bodyPitch: customBodyPitch }
                                          : {}),
                                      })
                                    }
                                    className="px-2 py-0.5 text-[11px] font-mono rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer transition-colors"
                                  >
                                    −1
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updatePairConfig(pairKey, {
                                        mode: 'custom',
                                        yaw: customYaw,
                                        bodyTurn: 1,
                                        ...(typeof customPitch === 'number' ? { pitch: customPitch } : {}),
                                        ...(typeof customBodyPitch === 'number'
                                          ? { bodyPitch: customBodyPitch }
                                          : {}),
                                      })
                                    }
                                    className="px-2 py-0.5 text-[11px] font-mono rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer transition-colors"
                                  >
                                    +1
                                  </button>
                                  <span className="font-mono tabular-nums text-md-primary w-11 text-right">
                                    {customBodyTurn > 0
                                      ? `+${customBodyTurn.toFixed(2)}`
                                      : customBodyTurn.toFixed(2)}
                                  </span>
                                </div>
                              </div>
                              <M3SliderTrack
                                value={customBodyTurn}
                                min={-1}
                                max={1}
                                step={0.05}
                                neutralValue={0}
                                defaultValue={0}
                                ariaLabel="Giro cuerpo en puente"
                                onChange={(val) =>
                                  updatePairConfig(pairKey, {
                                    mode: 'custom',
                                    yaw: customYaw,
                                    bodyTurn: val,
                                    ...(typeof customPitch === 'number' ? { pitch: customPitch } : {}),
                                    ...(typeof customBodyPitch === 'number'
                                      ? { bodyPitch: customBodyPitch }
                                      : {}),
                                  })
                                }
                              />
                            </div>

                            <div className="space-y-1.5 pt-2 border-t border-md-outline-variant/60">
                              <div className="flex items-center justify-between text-[11px] gap-2">
                                <span className="text-md-on-surface font-medium">Pitch cabeza en puente</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updatePairConfig(pairKey, {
                                      mode: 'custom',
                                      yaw: customYaw,
                                      bodyTurn: customBodyTurn,
                                      ...(typeof customPitch === 'number'
                                        ? {}
                                        : { pitch: Number((expr?.pitch ?? 0).toFixed(2)) }),
                                      ...(typeof customBodyPitch === 'number'
                                        ? { bodyPitch: customBodyPitch }
                                        : {}),
                                    })
                                  }
                                  className="px-2.5 py-0.5 text-[11px] font-medium rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer transition-colors"
                                >
                                  {typeof customPitch === 'number' ? 'Usar de escena' : 'Fijar Pitch'}
                                </button>
                              </div>
                              {typeof customPitch === 'number' ? (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="text-md-on-surface-variant">Arriba −1 / Abajo +1</span>
                                    <div className="flex items-center gap-1">
                                      {([-1, 0, 1] as const).map((pv) => (
                                        <button
                                          key={pv}
                                          type="button"
                                          onClick={() =>
                                            updatePairConfig(pairKey, {
                                              mode: 'custom',
                                              yaw: customYaw,
                                              bodyTurn: customBodyTurn,
                                              pitch: pv,
                                              ...(typeof customBodyPitch === 'number'
                                                ? { bodyPitch: customBodyPitch }
                                                : {}),
                                            })
                                          }
                                          className="px-2 py-0.5 text-[11px] font-mono rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer transition-colors"
                                        >
                                          {pv > 0 ? '+1' : pv}
                                        </button>
                                      ))}
                                      <span className="font-mono tabular-nums text-md-primary w-11 text-right">
                                        {customPitch > 0
                                          ? `+${customPitch.toFixed(2)}`
                                          : customPitch.toFixed(2)}
                                      </span>
                                    </div>
                                  </div>
                                  <M3SliderTrack
                                    value={customPitch}
                                    min={-1}
                                    max={1}
                                    step={0.05}
                                    neutralValue={0}
                                    defaultValue={0}
                                    ariaLabel="Pitch cabeza en puente"
                                    onChange={(val) =>
                                      updatePairConfig(pairKey, {
                                        mode: 'custom',
                                        yaw: customYaw,
                                        bodyTurn: customBodyTurn,
                                        pitch: val,
                                        ...(typeof customBodyPitch === 'number'
                                          ? { bodyPitch: customBodyPitch }
                                          : {}),
                                      })
                                    }
                                  />
                                </div>
                              ) : (
                                <div className="text-[11px] text-md-on-surface-variant">
                                  Conserva el Pitch de la escena.
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })()}
      </>
      )}

      {/* Per-character Turn Calibration, Load-time Report & Pose-0 Invariant Warnings */}
      {bundle && (() => {
        const turnCalib = resolveTurnCalibrationProfile(rigDefinition);
        const isCustomCalib = !isDefaultTurnCalibrationProfile(turnCalib);
        const auditReport = buildTurnCalibrationReport(bundle, ang);
        const fallbackPieces = auditReport.pieces.filter((p) => p.source === 'fallback');

        const activeHeadAxis: 'yaw' | 'pitch' = studioAxis;
        const headKeysForView = getHeadAxisKeys(profile, ang, activeHeadAxis);
        const invMinus = validateTurnPose0Invariants(
          bundle,
          ang,
          activeHeadAxis,
          'minus1',
          headKeysForView.minus1
        );
        const invPlus = validateTurnPose0Invariants(
          bundle,
          ang,
          activeHeadAxis,
          'plus1',
          headKeysForView.plus1
        );
        const poseWarnings = [...invMinus.warnings, ...invPlus.warnings];

        const updateCalib = (patch: Partial<TurnCalibrationProfile>) => {
          if (!onUpdateTurnCalibrationProfile) return;
          const next = sanitizeTurnCalibrationProfile({
            ...turnCalib,
            ...patch,
            groups: {
              ...turnCalib.groups,
              ...(patch.groups || {}),
            },
          });
          onUpdateTurnCalibrationProfile(
            isDefaultTurnCalibrationProfile(next) ? undefined : next
          );
        };

        const handleProposeTurnCalibWithAi = async () => {
          if (!onUpdateTurnCalibrationProfile || turnCalibAiBusy) return;
          setTurnCalibAiBusy(true);
          setTurnCalibAiNotice(null);
          try {
            const proportions = getRigReferenceProportions(bundle, ang);
            const res = await fetch('/api/studio/suggest-turn-calibration', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                characterName: rigDefinition?.name || bundle.sourceName,
                view: ang,
                proportions,
                auditReport,
                currentProfile: turnCalib,
              }),
            });
            const data = (await res.json().catch(() => ({}))) as {
              error?: string;
              result?: unknown;
            };
            if (!res.ok) {
              setTurnCalibAiNotice(
                data.error || 'No se pudo obtener una propuesta de calibración.'
              );
              return;
            }
            const proposed = sanitizeTurnCalibrationProfile(data.result);
            onUpdateTurnCalibrationProfile(
              isDefaultTurnCalibrationProfile(proposed) ? undefined : proposed
            );
            setTurnCalibAiNotice(
              proposed.rationale
                ? `Propuesta aplicada: ${proposed.rationale}`
                : 'Propuesta IA aplicada. Pulsa «Auto-rig» para regenerar el giro.'
            );
          } catch {
            setTurnCalibAiNotice(
              'No se pudo conectar con el servidor para proponer la calibración.'
            );
          } finally {
            setTurnCalibAiBusy(false);
          }
        };

        return (
          <div className="pt-3 border-t border-md-outline-variant/60">
            <button
              type="button"
              onClick={() => setTurnCalibOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 py-1.5 text-xs text-md-on-surface hover:text-md-primary cursor-pointer"
            >
              <span className="flex items-center gap-1.5 font-medium">
                {turnCalibOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-md-on-surface-variant" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-md-on-surface-variant" />
                )}
                <span>Calibración de giro por personaje</span>
                <InfoTip
                  title="Calibración de giro por personaje"
                  text="Ajusta cuánto se desplazan cabello, orejas, rasgos y ojos al usar Auto-rig según las proporciones reales de este personaje."
                />
              </span>
              <span className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-md-on-surface-variant">
                {(poseWarnings.length > 0 || auditReport.usesFallbacks) && (
                  <AlertTriangle className="w-3.5 h-3.5 text-md-warning shrink-0" />
                )}
                {isCustomCalib
                  ? `${turnCalib.globalIntensity.toFixed(2)}×`
                  : `${auditReport.measuredCount}/${auditReport.pieces.length}`}
              </span>
            </button>

            {turnCalibOpen && (
              <div className="mt-2 space-y-2.5">
                {/* Load-time calibration report */}
                <div className="p-3 rounded-2xl bg-md-surface-low md-elevation-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="flex items-center gap-1.5 font-medium text-md-on-surface">
                      {auditReport.usesFallbacks ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-md-warning shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-md-tertiary shrink-0" />
                      )}
                      <span>
                        Medidas en {HEAD_ANGLE_LABELS[ang]}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-md-on-surface-variant">
                      {auditReport.measuredCount} med. · {auditReport.fallbackCount} res.
                    </span>
                  </div>
                  {auditReport.usesFallbacks && (
                    <p className="text-[11px] text-md-on-warning-container bg-md-warning-container px-2.5 py-1.5 rounded-xl leading-snug">
                      Piezas con medida de reserva:{' '}
                      {fallbackPieces.map((p) => p.label).join(', ')}.
                    </p>
                  )}
                </div>

                {/* Global & group multipliers */}
                {onUpdateTurnCalibrationProfile && (
                  <div className="p-3 rounded-2xl bg-md-surface-low md-elevation-1 space-y-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-md-on-surface font-medium">Intensidad global</span>
                        <span className="font-mono tabular-nums text-md-primary">
                          {turnCalib.globalIntensity.toFixed(2)}×
                        </span>
                      </div>
                      <M3SliderTrack
                        value={turnCalib.globalIntensity}
                        min={TURN_CALIBRATION_BOUNDS.min}
                        max={TURN_CALIBRATION_BOUNDS.max}
                        step={0.05}
                        neutralValue={1}
                        defaultValue={1}
                        ariaLabel="Intensidad global de giro"
                        onChange={(val) => updateCalib({ globalIntensity: val })}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-2 border-t border-md-outline-variant/60">
                      {(['hair', 'ears', 'faceFeatures', 'eyes'] as TurnCalibrationGroupId[]).map(
                        (gid) => (
                          <div key={gid} className="space-y-0.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-md-on-surface-variant truncate">
                                {TURN_CALIBRATION_GROUP_LABELS[gid]}
                              </span>
                              <span className="font-mono tabular-nums text-md-on-surface">
                                {turnCalib.groups[gid].toFixed(2)}×
                              </span>
                            </div>
                            <M3SliderTrack
                              value={turnCalib.groups[gid]}
                              min={TURN_CALIBRATION_BOUNDS.min}
                              max={TURN_CALIBRATION_BOUNDS.max}
                              step={0.05}
                              neutralValue={1}
                              defaultValue={1}
                              ariaLabel={`Multiplicador de ${TURN_CALIBRATION_GROUP_LABELS[gid]}`}
                              onChange={(val) =>
                                updateCalib({
                                  groups: {
                                    ...turnCalib.groups,
                                    [gid]: val,
                                  },
                                })
                              }
                            />
                          </div>
                        )
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={handleProposeTurnCalibWithAi}
                        disabled={turnCalibAiBusy || !isOnline}
                        title={
                          !isOnline
                            ? 'Requiere conexión a internet'
                            : 'Proponer multiplicadores con IA según las medidas del personaje'
                        }
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-full bg-md-tertiary-container hover:brightness-95 dark:hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-md-on-tertiary-container cursor-pointer whitespace-nowrap transition-all"
                      >
                        {!isOnline ? (
                          <>
                            <WifiOff className="w-3.5 h-3.5 shrink-0" />
                            <span>Sin conexión</span>
                          </>
                        ) : (
                          <>
                            <Wand2 className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {turnCalibAiBusy ? 'Calculando...' : 'Proponer con IA'}
                            </span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSuggestFullPose(activeHeadAxis, extreme)}
                        title="Reaplica Auto-rig con estos multiplicadores respetando ediciones manuales"
                        className="px-3 py-1.5 text-[11px] font-medium rounded-full bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 text-md-on-secondary-container cursor-pointer whitespace-nowrap transition-all"
                      >
                        Aplicar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateTurnCalibrationProfile(undefined);
                          setTurnCalibAiNotice(null);
                        }}
                        disabled={!isCustomCalib}
                        title="Restablecer multiplicadores a 1.00×"
                        className="p-1.5 rounded-full bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high disabled:opacity-40 cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {turnCalibAiNotice && (
                      <p className="text-[11px] text-md-on-surface leading-snug">
                        {turnCalibAiNotice}
                      </p>
                    )}
                    {!turnCalibAiNotice && turnCalib.rationale && (
                      <p className="text-[11px] text-md-on-surface-variant leading-snug">
                        {turnCalib.rationale}
                      </p>
                    )}
                  </div>
                )}

                {/* Pose-0 geometric invariant warnings */}
                {poseWarnings.length > 0 && (
                  <div className="p-3 rounded-2xl bg-md-warning-container md-elevation-1 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-md-on-warning-container">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Invariantes pose 0 ({activeHeadAxis === 'yaw' ? 'Yaw' : 'Pitch'}):{' '}
                        {poseWarnings.length} aviso(s)
                      </span>
                    </div>
                    <ul className="space-y-0.5 text-[11px] text-md-on-warning-container/90 max-h-24 overflow-y-auto studio-scroll">
                      {poseWarnings.slice(0, 6).map((w, idx) => (
                        <li key={`${w.code}_${w.slot}_${w.extreme}_${idx}`} className="leading-snug">
                          {w.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}

export { mirrorPivotX, k };

