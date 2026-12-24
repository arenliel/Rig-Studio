import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  Eye,
  ImagePlus,
  Layers,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Wand2,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWA';
import { InfoTip } from './InfoTip';
import {
  ARM_INTENT_LABELS,
  computeSmartDefaultElbowPivotNorm,
  detectArmPoseIntent,
  extractForearmRuleKey,
  filterArmPosesForView,
  formatArmPoseLabelClean,
  getArmPerspectiveRole,
  getArmPoseRuleKey,
  isSplitArmPose,
  resolveArmEffectiveRule,
  resolveForearmLinkRule,
  resolveSplitArmPoseId,
  STANDARD_ARM_INTENTS,
} from '../rig/armResolver';
import {
  BODY_SLOT_META,
  getBodyPitchKeys,
  getBodyPoseKeys,
  getHeadAxisKeys,
  getSlotMeta,
  HEAD_ANGLE_LABELS,
  HEAD_SLOT_META,
  k,
} from '../rig/defaultProfiles';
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
  findGroupForSlot,
  isBodyStudioSlot,
  mapStudioAxisFromPoseAxis,
  resolveStudioGroups,
  type GroupAxisDeltaInput,
  type StudioGroupDescriptor,
} from '../rig/studioGroups';
import type { FrontBackPairInfo } from '../rig/slotMapping';
import type {
  ArmForearmLinkRule,
  ArmPoseCode,
  ArmRigConfig,
  BodySlotId,
  BridgePoseConfig,
  CervicalBodyPitchAdjust,
  CervicalBodyYawAdjust,
  ExpressionState,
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
  SlotParentRule,
  StandardArmIntent,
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
  onUpdateBridgePoses?: (bridgePoses: Record<string, BridgePoseConfig>) => void;
  onUpdateTurnCalibrationProfile?: (profile: TurnCalibrationProfile | undefined) => void;
  onChangeExpr?: (patch: Partial<ExpressionState>) => void;
  onUpdateArmIntent?: (
    side: 'Right' | 'Left',
    poseId: string,
    intent: StandardArmIntent | undefined,
    label?: string
  ) => void;
  armEditTarget?: 'upper' | 'forearm';
  onArmEditTargetChange?: (target: 'upper' | 'forearm') => void;
  pickingElbowPivot?: boolean;
  onTogglePickingElbowPivot?: () => void;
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
  onUpdateBodyYawNeck?: (
    extreme: 'minus1' | 'plus1',
    patch: Partial<CervicalBodyYawAdjust>
  ) => void;
  liveExtreme?: KeyExtreme;
  liveAxis?: StudioAxis;
  onUpdateBodyPitchForearmOverlap?: (
    extreme: 'minus1' | 'plus1',
    side: 'right' | 'left' | 'both',
    overlapPx: number
  ) => void;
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
  displayValue,
  onChange,
  comparison,
}: SliderRowProps) {
  const { compareEnabled, activeComparison, reportComparison, scheduleClearComparison } =
    useReferenceCompare();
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
            className="w-16 px-1.5 py-0.5 text-right font-mono tabular-nums text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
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

      <div className="relative flex items-center">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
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
  onUpdateBridgePoses,
  onUpdateTurnCalibrationProfile,
  onChangeExpr,
  onUpdateArmIntent,
  armEditTarget,
  onArmEditTargetChange,
  pickingElbowPivot = false,
  onTogglePickingElbowPivot,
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
  onUpdateBodyYawNeck,
  liveExtreme,
  liveAxis,
  onUpdateBodyPitchForearmOverlap,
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
  const [armAdvancedOpen, setArmAdvancedOpen] = useState(false);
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
        {(() => {
          const displayAxis = liveAxis ?? studioAxis;
          return (
            <div className="flex items-center gap-0.5 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg shrink-0">
              {(['yaw', 'pitch'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (onStudioAxisChange) {
                      onStudioAxisChange(id);
                    } else {
                      onAxisChange(isBodyAxis ? (id === 'pitch' ? 'bodyPitch' : 'body') : id);
                    }
                  }}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded-md cursor-pointer ${
                    displayAxis === id
                      ? 'bg-md-primary text-md-on-primary'
                      : 'text-md-on-surface-variant'
                  }`}
                >
                  {id === 'yaw' ? 'Yaw' : 'Pitch'}
                </button>
              ))}
            </div>
          );
        })()}

        {(() => {
          const displayExtreme = liveExtreme ?? extreme;
          return (
            <div className="flex-1 grid grid-cols-3 gap-0.5 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg font-mono tabular-nums">
              {(['minus1', 'zero', 'plus1'] as const).map((ext) => (
                <button
                  key={ext}
                  type="button"
                  onClick={() =>
                    onStudioExtremeChange ? onStudioExtremeChange(ext) : onExtremeChange(ext)
                  }
                  className={`py-1.5 text-[11px] font-medium rounded-md cursor-pointer ${
                    displayExtreme === ext
                      ? ext === 'minus1'
                        ? 'bg-amber-600/90 text-white'
                        : ext === 'zero'
                          ? 'bg-emerald-600/90 text-white'
                          : 'bg-md-primary text-md-on-primary'
                      : 'text-md-on-surface-variant'
                  }`}
                >
                  {ext === 'minus1' ? '−1' : ext === 'zero' ? '0' : '+1'}
                </button>
              ))}
            </div>
          );
        })()}

        <button
          type="button"
          onClick={() => setMobileControlsOpen((v) => !v)}
          aria-label="Más opciones de pose y auto-rig"
          className={`p-2 rounded-lg border shrink-0 cursor-pointer ${
            mobileControlsOpen
              ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
              : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant'
          }`}
        >
          <MoreHorizontal className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Unified Axis, Key Extreme, Preview Scope & Auto-rig Bar (full on lg+, collapsible options on mobile) */}
      <div
        className={`${
          mobileControlsOpen ? 'block' : 'hidden lg:block'
        } space-y-2.5 pb-2.5 lg:pb-3 border-b border-md-outline-variant`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-md-on-surface truncate">
            {isUnifiedGroupsView
              ? `${studioAxis === 'yaw' ? 'Yaw · Giro' : 'Pitch · Inclinación'} (${HEAD_ANGLE_LABELS[ang]})`
              : axis === 'bodyPitch'
                ? `Inclinación Corporal (${HEAD_ANGLE_LABELS[ang]})`
                : isBodyAxis
                  ? `Giro Corporal (${HEAD_ANGLE_LABELS[ang]})`
                  : `Eje de Cabeza (${HEAD_ANGLE_LABELS[ang]})`}
          </span>
          {!confirmResetProfile ? (
            <button
              type="button"
              onClick={() => setConfirmResetProfile(true)}
              className="text-[11px] text-md-on-surface-variant hover:text-amber-700 dark:hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Restaurar todas las poses clave de todas las vistas al perfil neutro"
            >
              Restaurar perfil base
            </button>
          ) : (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setConfirmResetProfile(false);
                  onResetProfileToDefault();
                }}
                className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-red-600 hover:bg-red-500 text-white cursor-pointer"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetProfile(false)}
                className="px-1.5 py-0.5 text-[10px] rounded border border-md-outline-variant text-md-on-surface hover:bg-md-surface-container cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>

        {/* 2-Way Unified Axis Switch: Yaw vs Pitch (desktop only; mobile uses compact 1-row bar above) */}
        {(() => {
          const displayAxis = liveAxis ?? studioAxis;
          return (
            <div className="hidden lg:grid grid-cols-2 gap-1 p-1 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
              {(
                [
                  ['yaw', 'Yaw (Horizontal)'],
                  ['pitch', 'Pitch (Vertical)'],
                ] as Array<[StudioAxis, string]>
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (onStudioAxisChange) {
                      onStudioAxisChange(id);
                    } else {
                      onAxisChange(isBodyAxis ? (id === 'pitch' ? 'bodyPitch' : 'body') : id);
                    }
                  }}
                  className={`min-h-[42px] lg:min-h-[36px] px-2 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    displayAxis === id
                      ? 'bg-md-primary text-md-on-primary'
                      : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          );
        })()}

        {/* Pose -1 / 0 / +1 Selector (desktop only; mobile uses compact 1-row bar above) */}
        {(() => {
          const displayExtreme = liveExtreme ?? extreme;
          return (
            <div className="hidden lg:grid grid-cols-3 gap-1 p-1 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
              <button
                type="button"
                onClick={() => (onStudioExtremeChange ? onStudioExtremeChange('minus1') : onExtremeChange('minus1'))}
                className={`min-h-[42px] lg:min-h-[36px] px-2 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                  displayExtreme === 'minus1'
                    ? 'bg-amber-600/90 text-white'
                    : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container'
                }`}
              >
                Pose −1
              </button>
              <button
                type="button"
                onClick={() => (onStudioExtremeChange ? onStudioExtremeChange('zero') : onExtremeChange('zero'))}
                className={`min-h-[42px] lg:min-h-[36px] px-2 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                  displayExtreme === 'zero'
                    ? 'bg-emerald-600/90 text-white'
                    : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container'
                }`}
              >
                Pose 0
              </button>
              <button
                type="button"
                onClick={() => (onStudioExtremeChange ? onStudioExtremeChange('plus1') : onExtremeChange('plus1'))}
                className={`min-h-[42px] lg:min-h-[36px] px-2 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                  displayExtreme === 'plus1'
                    ? 'bg-md-primary text-md-on-primary'
                    : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container'
                }`}
              >
                Pose +1
              </button>
            </div>
          );
        })()}

        {/* 3-Way Preview Isolation Toggle (Ambos | Cabeza | Cuerpo) */}
        {onPreviewScopeChange && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-md-on-surface-variant px-0.5">
              <span>Previsualizar en lienzo</span>
              <span>
                {previewScope === 'both'
                  ? 'Cabeza + Cuerpo juntos'
                  : previewScope === 'head'
                    ? 'Solo Cabeza'
                    : 'Solo Cuerpo'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
              {(
                [
                  ['both', 'Ambos'],
                  ['head', 'Cabeza'],
                  ['body', 'Cuerpo'],
                ] as Array<[StudioPreviewScope, string]>
              ).map(([scId, scLabel]) => (
                <button
                  key={scId}
                  type="button"
                  onClick={() => onPreviewScopeChange(scId)}
                  className={`min-h-[32px] px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    previewScope === scId
                      ? 'bg-md-secondary-container text-md-on-secondary-container border border-md-primary/40'
                      : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container'
                  }`}
                >
                  {scLabel}
                </button>
              ))}
            </div>
          </div>
        )}

        {(onToggleIsolateAxisPreview || onToggleLockZeroDrag) && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 pt-0.5 text-[10px] text-md-on-surface-variant">
            {onToggleIsolateAxisPreview && (
              <label
                title="Al cambiar o editar un eje (p. ej. Pitch), pone automáticamente el eje opuesto (Yaw) en 0 para evitar vistas diagonales confusas."
                className="flex items-center gap-1.5 cursor-pointer hover:text-md-on-surface select-none"
              >
                <input
                  type="checkbox"
                  checked={isolateAxisPreview}
                  onChange={onToggleIsolateAxisPreview}
                  className="accent-md-primary w-3 h-3"
                />
                <span>Aislar eje al editar</span>
                <InfoTip
                  title="Aislar eje al editar"
                  text="Al cambiar o editar un eje (por ejemplo Pitch), pone el eje opuesto (Yaw) en 0 automáticamente para evitar vistas diagonales mientras calibras."
                />
              </label>
            )}
            {onToggleLockZeroDrag && (
              <label
                title="Evita mover accidentalmente la Pose 0 al hacer clic y arrastrar capas en el lienzo."
                className="flex items-center gap-1.5 cursor-pointer hover:text-md-on-surface select-none"
              >
                <input
                  type="checkbox"
                  checked={lockZeroDrag}
                  onChange={onToggleLockZeroDrag}
                  className="accent-emerald-500 w-3 h-3"
                />
                <span>Bloquear arrastre en 0</span>
                <InfoTip
                  title="Bloquear arrastre en Pose 0"
                  text="Protege la postura base neutra (0) para no desplazar capas por error al hacer clic o arrastrar en el lienzo."
                />
              </label>
            )}
          </div>
        )}

        {/* Unified or Scoped Auto-rig Button */}
        <div className="flex items-center justify-between gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() =>
              isUnifiedGroupsView && onSuggestUnifiedPose
                ? onSuggestUnifiedPose(extreme)
                : onSuggestFullPose(axis, extreme)
            }
            title="Calcula automáticamente −1 y +1 en esta vista respetando capas editadas manualmente"
            className="flex-1 min-w-0 min-h-[38px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 text-md-on-secondary-container border border-md-primary/40 transition-all cursor-pointer whitespace-nowrap"
          >
            <Wand2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isUnifiedGroupsView
                ? `Auto-rig −1 y +1 · ${
                    previewScope === 'both'
                      ? 'Cabeza y Cuerpo'
                      : previewScope === 'head'
                        ? 'Solo Cabeza'
                        : 'Solo Cuerpo'
                  }`
                : isGenericMultiSelect
                  ? `Auto-rig −1 y +1 · selección (${selectedSlots?.length})`
                  : `Auto-rig −1 y +1 · ${isBodyAxis ? 'cuerpo' : 'cabeza'}`}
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
            className="w-full min-h-[38px] flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <ArrowLeft className="w-3.5 h-3.5 text-md-primary shrink-0" />
              <span>Volver a Grupos ({studioAxis === 'yaw' ? 'Yaw' : 'Pitch'})</span>
            </span>
            <span className="text-[10px] text-md-on-surface-variant">Modo Pieza</span>
          </button>
        )}

        {autoRigNotice && (
          <div className="text-[11px] text-amber-800 dark:text-amber-200/90 bg-amber-500/12 border border-amber-600/35 dark:border-amber-500/30 rounded-lg px-2 py-1.5 leading-snug">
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
          bundle={bundle}
          expr={expr}
          activeGroupId={findGroupForSlot(
            effectiveSlot,
            resolveStudioGroups(capabilities, ang)
          )}
          onApplyGroupDelta={onApplyStudioGroupDelta!}
          onMirrorGroup={onMirrorStudioGroup!}
          onResetGroup={onResetStudioGroup!}
          onUpdateNeckHeadTransform={(patch) =>
            onUpdateTransform(studioAxis, extreme, 'neck', patch)
          }
          onUpdateBodyYawNeck={(ext, patch) => onUpdateBodyYawNeck?.(ext, patch)}
          onUpdateBodyPitchCervical={(ext, patch) => onUpdateBodyPitchCervical?.(ext, patch)}
          onUpdateBodyPitchForearmOverlap={onUpdateBodyPitchForearmOverlap}
          onUpdateSlotTransform={(slotId, patch) => {
            const isBodySlot = isBodyStudioSlot(slotId, capabilities);
            const storageAxis = isBodySlot
              ? studioAxis === 'pitch'
                ? 'bodyPitch'
                : 'body'
              : studioAxis;
            onUpdateTransform(storageAxis, extreme, slotId, patch);
          }}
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
      <div className="space-y-2.5 pb-3 border-b border-md-outline-variant">
        {isGenericMultiSelect ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-cyan-700 dark:text-cyan-200 leading-tight">
                Selección múltiple ({selectedSlots?.length} capas)
              </h3>
              {onClearMultiSelect && (
                <button
                  type="button"
                  onClick={onClearMultiSelect}
                  className="text-[11px] text-cyan-700 dark:text-cyan-300 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Editar solo 1 capa
                </button>
              )}
            </div>

            {/* Interactive chip selector to jump directly to a single component */}
            <div className="flex flex-wrap gap-1">
              {selectedSlots?.map((slotId) => {
                const chipLabel = getSlotMeta(slotId, customSlots, ang).label.split(' (')[0];
                return (
                  <button
                    key={slotId}
                    type="button"
                    onClick={() => onSelectSlot(slotId)}
                    title={`Clic para calibrar únicamente «${chipLabel}»`}
                    className="px-2 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest hover:border-md-primary/60 hover:bg-md-secondary-container text-md-on-surface hover:text-md-on-secondary-container cursor-pointer transition-colors"
                  >
                    {chipLabel}
                  </button>
                );
              })}
            </div>

            {onApplyRelativeMultiDelta && (
              <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-600/35 dark:border-cyan-500/35 space-y-2">
                <p className="text-[10px] text-md-on-surface leading-snug">
                  Ajuste relativo conjunto en {extreme === 'zero' ? 'Pose 0' : extreme === 'plus1' ? 'Pose +1' : 'Pose −1'} (cada capa usa su propio pivote):
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-1">
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ dx: -2 })}
                    className="py-2 sm:py-1 text-[11px] sm:text-[10px] font-mono rounded bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface border border-md-outline-variant cursor-pointer"
                  >
                    ΔX −2
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ dx: 2 })}
                    className="py-2 sm:py-1 text-[11px] sm:text-[10px] font-mono rounded bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface border border-md-outline-variant cursor-pointer"
                  >
                    ΔX +2
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ dy: -2 })}
                    className="py-2 sm:py-1 text-[11px] sm:text-[10px] font-mono rounded bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface border border-md-outline-variant cursor-pointer"
                  >
                    ΔY −2
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ dy: 2 })}
                    className="py-2 sm:py-1 text-[11px] sm:text-[10px] font-mono rounded bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface border border-md-outline-variant cursor-pointer"
                  >
                    ΔY +2
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ scaleDelta: -0.02 })}
                    className="py-2 sm:py-1 text-[11px] sm:text-[10px] font-mono rounded bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface border border-md-outline-variant cursor-pointer"
                  >
                    Esc −2%
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ scaleDelta: 0.02 })}
                    className="py-2 sm:py-1 text-[11px] sm:text-[10px] font-mono rounded bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface border border-md-outline-variant cursor-pointer"
                  >
                    Esc +2%
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ rotDelta: -1 })}
                    className="py-2 sm:py-1 text-[11px] sm:text-[10px] font-mono rounded bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface border border-md-outline-variant cursor-pointer"
                  >
                    Rot −1°
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyRelativeMultiDelta({ rotDelta: 1 })}
                    className="py-2 sm:py-1 text-[11px] sm:text-[10px] font-mono rounded bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface border border-md-outline-variant cursor-pointer"
                  >
                    Rot +1°
                  </button>
                </div>
                {selectedSlots?.includes('armRight') && selectedSlots?.includes('armLeft') && (
                  <div className="space-y-1.5 pt-1.5 border-t border-cyan-600/25 dark:border-cyan-500/25">
                    <div className="flex items-center justify-between gap-2 text-[10px] text-cyan-800 dark:text-cyan-200">
                      <span>Simetría de ambos brazos</span>
                      {onToggleSyncBothArms && (
                        <label className="flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={syncBothArms}
                            onChange={onToggleSyncBothArms}
                            className="accent-cyan-500 w-3 h-3"
                          />
                          <span>Vincular</span>
                        </label>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-1">
                      <button
                        type="button"
                        onClick={() => onApplyRelativeMultiDelta({ dx: 2, mirrorArms: true })}
                        className="py-2 sm:py-1 text-[11px] sm:text-[10px] font-mono rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-800 dark:text-cyan-100 border border-cyan-600/35 dark:border-cyan-500/40 cursor-pointer"
                        title="Abrir ambos brazos hacia afuera de forma simétrica"
                      >
                        Abrir
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyRelativeMultiDelta({ dx: -2, mirrorArms: true })}
                        className="py-2 sm:py-1 text-[11px] sm:text-[10px] font-mono rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-800 dark:text-cyan-100 border border-cyan-600/35 dark:border-cyan-500/40 cursor-pointer"
                        title="Cerrar ambos brazos hacia el centro de forma simétrica"
                      >
                        Cerrar
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyRelativeMultiDelta({ rotDelta: -1, mirrorArms: true })}
                        className="py-2 sm:py-1 text-[11px] sm:text-[10px] font-mono rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-800 dark:text-cyan-100 border border-cyan-600/35 dark:border-cyan-500/40 cursor-pointer"
                        title="Rotación opuesta (-1° / +1°)"
                      >
                        ∠ −/+
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyRelativeMultiDelta({ rotDelta: 1, mirrorArms: true })}
                        className="py-1 text-[10px] font-mono rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-800 dark:text-cyan-100 border border-cyan-600/35 dark:border-cyan-500/40 cursor-pointer"
                        title="Rotación opuesta (+1° / -1°)"
                      >
                        ∠ +/−
                      </button>
                    </div>
                  </div>
                )}
                {onMirrorToOpposite && extreme !== 'zero' && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => onMirrorToOpposite(axis, extreme, selectedSlots || [])}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-800 dark:text-cyan-100 border border-cyan-600/40 dark:border-cyan-500/50 transition-colors cursor-pointer"
                      title="Copia todas las capas seleccionadas al extremo opuesto invirtiendo X, rotación y pivote (intercambiando pares Izq/Der y sombras separadas)"
                    >
                      <Copy className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-300" />
                      Simetrizar selección a {extreme === 'plus1' ? '−1' : '+1'}
                    </button>
                  </div>
                )}
              </div>
            )}
            {onResetSlots && (
              <button
                type="button"
                onClick={() => onResetSlots(axis, extreme, selectedSlots || [])}
                title={`Restaura todas las capas seleccionadas en ${extreme === 'zero' ? 'Pose 0' : extreme === 'plus1' ? 'Pose +1' : 'Pose −1'} a valores neutros (incluye sombras separadas y pares Frente/Trasero)`}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface border border-md-outline-variant transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-md-on-surface-variant" />
                Restablecer selección en {extreme === 'zero' ? 'Pose 0' : extreme === 'plus1' ? 'Pose +1' : 'Pose −1'} ({selectedSlots?.length})
              </button>
            )}
          </div>
        ) : isNeckInBodyAxis ? (
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-semibold text-md-on-surface leading-tight">
                    {selectedSlot === 'neckShadow' ? 'Sombra del Cuello' : 'Cuello'}
                  </h3>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/12 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35">
                    {axis === 'bodyPitch' ? 'Inclinación Corporal' : 'Giro Corporal'}
                  </span>
                </div>
                <p className="text-[11px] text-md-on-surface-variant leading-relaxed mt-1">
                  {axis === 'bodyPitch'
                    ? 'En inclinación corporal el cuello y la cabeza se ajustan desde «Ajuste cervical en inclinación» sin alterar las poses de Cabeza (Yaw/Pitch).'
                    : 'En giro corporal el cuello sigue al torso y la cabeza automáticamente. Para moverlo de forma independiente en el giro de cabeza, cambia al eje de Cabeza.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {axis === 'bodyPitch' && extreme === 'zero' && (
                <>
                  <button
                    type="button"
                    onClick={() => onExtremeChange('minus1')}
                    className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-amber-600/35 dark:border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 cursor-pointer"
                  >
                    Ir a Pose −1 (atrás)
                  </button>
                  <button
                    type="button"
                    onClick={() => onExtremeChange('plus1')}
                    className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-cyan-600/35 dark:border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-800 dark:text-cyan-200 cursor-pointer"
                  >
                    Ir a Pose +1 (adelante)
                  </button>
                </>
              )}
              {axis === 'body' && (
                <button
                  type="button"
                  onClick={() => onAxisChange('bodyPitch')}
                  className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-cyan-600/35 dark:border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-800 dark:text-cyan-200 cursor-pointer"
                >
                  Ir a Inclinación Corporal (Cervical)
                </button>
              )}
              <button
                type="button"
                onClick={() => onAxisChange(axis === 'bodyPitch' ? 'pitch' : 'yaw')}
                className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
              >
                Editar Cuello en Cabeza ({axis === 'bodyPitch' ? 'Pitch' : 'Yaw'}) →
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-semibold text-md-on-surface leading-tight">
                    {unifiedPair
                      ? `${unifiedPair.label} (${
                          unifiedPair.middleSlots.length > 0
                            ? 'Frente + Medio + Trasero'
                            : 'Frente + Trasero'
                        })`
                      : meta.label}
                  </h3>
                  {unifiedPair && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/12 text-cyan-800 dark:text-cyan-200 border border-cyan-600/35 dark:border-cyan-500/35">
                      {unifiedPair.middleSlots.length > 0
                        ? 'Frente + Medio + Trasero'
                        : 'Frente + Trasero'}
                    </span>
                  )}
                  {isCustomSlot && (
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-md-secondary-container text-md-on-secondary-container border border-md-primary/35">
                      Custom
                    </span>
                  )}
                  {currentTransform.editedManually && (
                    <button
                      type="button"
                      onClick={() => onToggleEditedManually?.(axis, extreme, effectiveSlot, false)}
                      title="Editada manualmente: Auto-rig la respeta y no la sobrescribe. Clic para liberar."
                      className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-600/35 dark:border-amber-500/35 hover:bg-amber-500/25 cursor-pointer"
                    >
                      Protegida (manual)
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-md-on-surface-variant leading-relaxed mt-1">
                  {unifiedPair
                    ? isVerticalAxis
                      ? 'Frente y Trasero se mueven juntos en este eje vertical manteniendo el paralaje vertical (arriba/abajo) entre ambos planos.'
                      : unifiedPair.shareHorizontalScale
                        ? 'Frente y borde trasero comparten padre y compresión horizontal, con ajuste de paralaje horizontal relativo.'
                        : 'Frontal y Trasero se mueven juntos manteniendo el paralaje horizontal y conservando el encogimiento horizontal independiente del trasero.'
                    : meta.tip}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onResetSlot(axis, extreme, effectiveSlot)}
                title="Restaurar esta capa a valores neutros (0)"
                className="p-1.5 rounded border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {unifiedPair && (
              <div className="p-2.5 rounded-lg bg-md-surface-lowest border border-cyan-600/35 dark:border-cyan-500/30 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-cyan-800 dark:text-cyan-200">
                    Dinámica Frente ↔ Trasero
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectSlot(unifiedPair.frontSlot)}
                      className="px-1.5 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                      title="Calibrar únicamente la capa Frontal"
                    >
                      Solo Frontal
                    </button>
                    {unifiedPair.middleSlots.map((ms) => (
                      <button
                        key={ms}
                        type="button"
                        onClick={() => onSelectSlot(ms)}
                        className="px-1.5 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                      >
                        {getSlotMeta(ms, customSlots, ang).label.split(' (')[0]}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => onSelectSlot(unifiedPair.backSlot)}
                      className="px-1.5 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                      title="Calibrar únicamente la capa Trasera"
                    >
                      Solo Trasero
                    </button>
                  </div>
                </div>

                {pairFrontTransform && pairBackTransform && (
                  <>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-md-on-surface">
                          {isVerticalAxis
                            ? 'Paralaje vertical frente ↔ trasero'
                            : 'Paralaje horizontal frente ↔ trasero'}{' '}
                          ({extreme === 'zero' ? 'Pose 0' : extreme === 'plus1' ? '+1' : '−1'})
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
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
                              className="text-[10px] text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                            >
                              0px
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        type="range"
                        min={-35}
                        max={35}
                        step={0.5}
                        value={pairParallaxPx}
                        onChange={(e) => {
                          const offset = parseFloat(e.target.value);
                          onUpdateTransform(
                            axis,
                            extreme,
                            unifiedPair.backSlot,
                            isVerticalAxis
                              ? { dy: Math.round((pairFrontTransform.dy + offset) * 100) / 100 }
                              : { dx: Math.round((pairFrontTransform.dx + offset) * 100) / 100 }
                          );
                        }}
                        className="studio-slider"
                      />
                    </div>

                    {!unifiedPair.shareHorizontalScale && (
                      <div className="pt-1.5 border-t border-md-outline-variant space-y-2">
                        <SliderRow
                          label="Compresión horizontal Trasero (W%)"
                          value={pairBackTransform.scaleX}
                          min={0.4}
                          max={1.4}
                          step={0.005}
                          unit="%"
                          displayValue={(pairBackTransform.scaleX * 100).toFixed(1)}
                          onChange={(scaleX) =>
                            onUpdateTransform(axis, extreme, unifiedPair.backSlot, { scaleX })
                          }
                        />
                        <p className="text-[10px] text-md-on-surface-variant leading-snug">
                          El ancho del trasero se conserva independiente para que encoga hacia dentro al girar sin aplastar el frontal.
                        </p>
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
                  className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface border border-md-outline-variant transition-colors cursor-pointer whitespace-nowrap"
                  title="Copia esta capa al extremo opuesto invirtiendo X, rotación y pivote (intercambiando pares Izq/Der en ejes horizontales)"
                >
                  <Copy className="w-3 h-3 text-md-on-surface-variant" />
                  Simetrizar a {extreme === 'plus1' ? '−1' : '+1'}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Simplified Deterministic Arm Rules:
          - Upper-Arm link + Elbow order saved ONCE PER POSE (stable key: side + poseId)
          - Fine Forearm transforms saved PER VIEW (stable key: view + side + poseId) */}
      {isArmSlot && onUpdateArmConfig && (
        <div className="p-2.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant space-y-2.5">
          {(() => {
            const roleInfo = getArmPerspectiveRole(ang, activeArmSide);
            const poseId = activeArmPoseInfo?.id || activeArmCode || '';
            const poseRuleKey = getArmPoseRuleKey(activeArmSide, poseId);
            const legacyForearmKey = extractForearmRuleKey(activeArmPoseInfo?.forearmPath, poseId);
            const pass = activeArmPoseInfo?.pass || 'Front';
            const linkRule = resolveForearmLinkRule(
              rigDefinition,
              ang,
              legacyForearmKey || poseId,
              activeArmPoseInfo?.upperArmPath,
              {
                side: activeArmSide,
                armPoseId: poseId,
                forearmPath: activeArmPoseInfo?.forearmPath,
                label: activeArmPoseInfo?.label,
              }
            );

            const updatePoseLink = (patch: Partial<ArmForearmLinkRule> | null) => {
              const cfg = rigDefinition?.armRigConfig || {};
              const nextForearmLinks = { ...(cfg.forearmLinks || {}) };
              if (patch === null) {
                delete nextForearmLinks[poseRuleKey];
              } else {
                const existing = nextForearmLinks[poseRuleKey] || {
                  upperArmPath: linkRule.upperArmPath,
                  elbowOrder: linkRule.elbowOrder,
                };
                nextForearmLinks[poseRuleKey] = {
                  ...existing,
                  ...patch,
                };
              }
              onUpdateArmConfig({
                ...cfg,
                forearmLinks: nextForearmLinks,
              });
            };

            const updateViewFineTransform = (patch: Partial<ArmForearmLinkRule> | null) => {
              const cfg = rigDefinition?.armRigConfig || {};
              const nextTransformsByView = { ...(cfg.forearmTransformsByView || {}) };
              const viewMap = { ...(nextTransformsByView[ang] || {}) };
              if (patch === null) {
                delete viewMap[poseRuleKey];
                if (Object.keys(viewMap).length === 0) {
                  delete nextTransformsByView[ang];
                } else {
                  nextTransformsByView[ang] = viewMap;
                }
              } else {
                const existing = viewMap[poseRuleKey] || {};
                viewMap[poseRuleKey] = {
                  ...existing,
                  ...patch,
                };
                nextTransformsByView[ang] = viewMap;
              }
              onUpdateArmConfig({
                ...cfg,
                forearmTransformsByView: nextTransformsByView,
              });
            };

            return (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-md-on-surface truncate">
                        {roleInfo.label}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-md-secondary-container border border-md-primary/35 text-[9px] font-mono text-md-on-secondary-container shrink-0">
                        Solo {HEAD_ANGLE_LABELS[ang]}
                      </span>
                    </div>
                    <div className="text-[10px] text-md-on-surface-variant mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span>
                        {pass === 'Behind' ? 'Detrás (Under)' : 'Delante (Over)'}
                      </span>
                      {activeArmPoseInfo && (
                        <>
                          <span className="text-md-outline">·</span>
                          <span className="text-cyan-700 dark:text-cyan-200 font-medium truncate">
                            {formatArmPoseLabelClean(activeArmPoseInfo)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  {(linkRule.hasPoseOverride || linkRule.hasViewOverride) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (linkRule.hasViewOverride) updateViewFineTransform(null);
                        else updatePoseLink(null);
                      }}
                      className="text-[10px] text-amber-700 dark:text-amber-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {linkRule.hasViewOverride ? 'Restaurar vista' : 'Restaurar pose'}
                    </button>
                  )}
                </div>

                {activeArmPoseInfo?.isSplit ? (
                  <>
                    {/* Segmented toggle: Brazo superior (Padre) vs Antebrazo (Hijo) */}
                    <div className="space-y-1 pt-0.5">
                      <span className="text-[10px] text-md-on-surface-variant block">
                        Segmento a posicionar ({HEAD_ANGLE_LABELS[ang]})
                      </span>
                      <div className="grid grid-cols-2 gap-1 p-0.5 bg-md-surface-low border border-md-outline-variant rounded-md">
                        <button
                          type="button"
                          onClick={() => setActiveArmEditTarget('upper')}
                          className={`py-1.5 px-2 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                            activeArmEditTarget === 'upper'
                              ? 'bg-md-primary text-md-on-primary'
                              : 'text-md-on-surface-variant hover:text-md-on-surface'
                          }`}
                        >
                          Brazo superior (Padre)
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveArmEditTarget('forearm')}
                          className={`py-1.5 px-2 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                            activeArmEditTarget === 'forearm'
                              ? 'bg-cyan-600 text-white'
                              : 'text-md-on-surface-variant hover:text-md-on-surface'
                          }`}
                        >
                          Antebrazo (Hijo)
                        </button>
                      </div>
                    </div>

                    {/* Forearm-only vs Upper-Arm-only controls */}
                    {activeArmEditTarget === 'upper' ? (
                      <div className="space-y-2">
                        <p className="text-[10px] text-md-on-surface-variant leading-relaxed">
                          Calibrando el <strong className="text-md-on-surface">brazo superior</strong>{' '}
                          (pivote de transformación, giro del cuerpo, anclaje al torso y uso en Escenas).
                          Para el codo y antebrazo, cambia a <strong className="text-cyan-700 dark:text-cyan-200">Antebrazo (Hijo)</strong>.
                        </p>
                        {onOpenAddArmCombo && linkRule.upperArmPath && linkRule.upperArmPath !== 'none' && (
                          <button
                            type="button"
                            onClick={() => {
                              const upperPath = linkRule.upperArmPath;
                              if (!upperPath || upperPath === 'none') return;
                              const upperName = upperPath.split('/').pop() || 'Brazo';
                              onOpenAddArmCombo({
                                side: activeArmSide,
                                pass,
                                upperArmPath: upperPath,
                                upperAngleLabel: `${upperName} (${pass === 'Behind' ? 'Under' : 'Over'})`,
                              });
                            }}
                            className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-dashed border-md-primary/50 bg-md-secondary-container/70 hover:bg-md-secondary-container text-md-on-secondary-container transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 shrink-0" />
                            <span>Combinar con otro Antebrazo (PSD o PNG)</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        {/* Reglas generales de esta pose de Antebrazo (todas las vistas) */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-md-on-surface-variant">
                              En el codo, ¿qué se ve encima? (todas las vistas)
                            </span>
                            <span className="text-[9px] font-mono text-md-on-surface-variant">
                              Sugerido:{' '}
                              {linkRule.suggestedElbowOrder === 'upper_over_forearm'
                                ? 'Brazo sup.'
                                : 'Antebrazo'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1 p-0.5 bg-md-surface-low border border-md-outline-variant rounded-md">
                            <button
                              type="button"
                              onClick={() => updatePoseLink({ elbowOrder: 'forearm_over_upper' })}
                              className={`py-1.5 px-2 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                                linkRule.elbowOrder === 'forearm_over_upper'
                                  ? 'bg-md-primary text-md-on-primary'
                                  : 'text-md-on-surface-variant hover:text-md-on-surface'
                              }`}
                            >
                              Antebrazo encima
                            </button>
                            <button
                              type="button"
                              onClick={() => updatePoseLink({ elbowOrder: 'upper_over_forearm' })}
                              className={`py-1.5 px-2 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                                linkRule.elbowOrder === 'upper_over_forearm'
                                  ? 'bg-md-primary text-md-on-primary'
                                  : 'text-md-on-surface-variant hover:text-md-on-surface'
                              }`}
                            >
                              Brazo superior encima
                            </button>
                          </div>
                        </div>

                        {/* Exact Child Transform Editor for Forearm in current view */}
                        <div className="pt-2 border-t border-cyan-600/25 dark:border-cyan-500/25 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-cyan-800 dark:text-cyan-200">
                              Posición exacta de Antebrazo ({HEAD_ANGLE_LABELS[ang]})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateViewFineTransform({
                                  offsetX: 0,
                                  offsetY: 0,
                                  rotDeg: 0,
                                  scaleX: 1,
                                  scaleY: 1,
                                })
                              }
                              className="text-[10px] text-amber-700 dark:text-amber-300 hover:underline cursor-pointer whitespace-nowrap"
                            >
                              Restaurar Antebrazo
                            </button>
                          </div>
                          <p className="text-[10px] text-md-on-surface-variant leading-relaxed">
                            El antebrazo hereda el movimiento del Brazo superior. Estos ajustes finos
                            solo afectan a esta pose en {HEAD_ANGLE_LABELS[ang]}.
                          </p>

                        <SliderRow
                          label="Desplazamiento Antebrazo ΔX"
                          value={linkRule.offsetX}
                          min={-200}
                          max={200}
                          step={1}
                          unit="px"
                          onChange={(offsetX) => updateViewFineTransform({ offsetX })}
                        />
                        <SliderRow
                          label="Desplazamiento Antebrazo ΔY"
                          value={linkRule.offsetY}
                          min={-200}
                          max={200}
                          step={1}
                          unit="px"
                          onChange={(offsetY) => updateViewFineTransform({ offsetY })}
                        />
                        <SliderRow
                          label="Rotación Antebrazo"
                          value={linkRule.rotDeg}
                          min={-180}
                          max={180}
                          step={1}
                          unit="°"
                          onChange={(rotDeg) => updateViewFineTransform({ rotDeg })}
                        />
                        <SliderRow
                          label="Escala Horizontal Antebrazo"
                          value={linkRule.scaleX}
                          min={0.5}
                          max={1.5}
                          step={0.01}
                          unit="%"
                          displayValue={(linkRule.scaleX * 100).toFixed(0)}
                          onChange={(scaleX) => updateViewFineTransform({ scaleX })}
                        />
                        <SliderRow
                          label="Escala Vertical Antebrazo"
                          value={linkRule.scaleY}
                          min={0.5}
                          max={1.5}
                          step={0.01}
                          unit="%"
                          displayValue={(linkRule.scaleY * 100).toFixed(0)}
                          onChange={(scaleY) => updateViewFineTransform({ scaleY })}
                        />

                        {(() => {
                          const viewPfx =
                            ang === 'fr'
                              ? 'Frt'
                              : ang === 'profile'
                                ? 'Prof'
                                : ang === 'back34'
                                  ? 'Back34'
                                  : ang === 'back0'
                                    ? 'Back0'
                                    : 'Aren';
                          const upPath = linkRule.upperArmPath || activeArmPoseInfo?.upperArmPath;
                          const upperAsset =
                            upPath && upPath !== 'none'
                              ? bundle?.nodes[`${viewPfx}/${upPath}`] || bundle?.nodes[upPath]
                              : undefined;
                          const foreAsset = activeArmPoseInfo?.forearmPath
                            ? bundle?.nodes[`${viewPfx}/${activeArmPoseInfo.forearmPath}`] ||
                              bundle?.nodes[activeArmPoseInfo.forearmPath]
                            : undefined;
                          const smartElbow = computeSmartDefaultElbowPivotNorm(
                            upperAsset,
                            foreAsset,
                            poseId,
                            activeArmPoseInfo?.forearmPath
                          );
                          const effectiveElbow = linkRule.elbowPivotNorm || smartElbow;
                          return (
                            <div className="pt-1.5 border-t border-md-outline-variant space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] text-md-on-surface">
                                  Pivote de giro del codo
                                </span>
                                <span className="text-[10px] font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                                  {Math.round(effectiveElbow.x * 100)}%,{' '}
                                  {Math.round(effectiveElbow.y * 100)}%
                                  {linkRule.elbowPivotNorm ? '' : ' (auto)'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {onTogglePickingElbowPivot && (
                                  <button
                                    type="button"
                                    onClick={onTogglePickingElbowPivot}
                                    className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                                      pickingElbowPivot
                                        ? 'bg-cyan-600 text-white border-cyan-500'
                                        : 'bg-md-surface-low hover:bg-md-surface-container text-cyan-800 dark:text-cyan-200 border-cyan-600/40 dark:border-cyan-500/40'
                                    }`}
                                  >
                                    <Crosshair className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      {pickingElbowPivot
                                        ? 'Haz clic o arrastra en el codo… (Listo)'
                                        : 'Colocar codo en el lienzo'}
                                    </span>
                                  </button>
                                )}
                                {linkRule.elbowPivotNorm && (
                                  <button
                                    type="button"
                                    onClick={() => updateViewFineTransform({ elbowPivotNorm: undefined })}
                                    title="Volver al pivote de codo automático"
                                    className="px-2 py-1.5 text-[10px] rounded-lg border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface cursor-pointer shrink-0"
                                  >
                                    Auto
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                        </div>
                      </>
                    )}

                    {/* Collapsible Elbow Limits: only when editing Forearm (todas las vistas) */}
                    {activeArmEditTarget === 'forearm' && (
                      <div className="pt-1 border-t border-md-outline-variant">
                        <button
                          type="button"
                          onClick={() => setArmAdvancedOpen((v) => !v)}
                          className="w-full flex items-center justify-between text-[10px] text-md-on-surface-variant hover:text-md-on-surface py-0.5 cursor-pointer"
                        >
                          <span>Límites de rotación del codo (todas las vistas)</span>
                          {armAdvancedOpen ? (
                            <ChevronDown className="w-3 h-3" />
                          ) : (
                            <ChevronRight className="w-3 h-3" />
                          )}
                        </button>

                        {armAdvancedOpen && (
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                              <span className="text-[10px] text-md-on-surface-variant block">Codo Mín (°)</span>
                              <input
                                type="number"
                                min={-160}
                                max={0}
                                step={5}
                                value={linkRule.forearmRotMinDeg ?? -90}
                                onChange={(e) =>
                                  updatePoseLink({
                                    forearmRotMinDeg: Number(e.target.value) || -90,
                                  })
                                }
                                className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[10px] text-md-on-surface-variant block">Codo Máx (°)</span>
                              <input
                                type="number"
                                min={0}
                                max={160}
                                step={5}
                                value={linkRule.forearmRotMaxDeg ?? 90}
                                onChange={(e) =>
                                  updatePoseLink({
                                    forearmRotMaxDeg: Number(e.target.value) || 90,
                                  })
                                }
                                className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-[10px] text-md-on-surface-variant leading-relaxed">
                    Esta pose es de 1 pieza completa. Su profundidad respecto al torso viene fijada
                    por su carpeta PSD ({pass === 'Behind' ? 'Under' : 'Over'}).
                  </p>
                )}

                {isArmSlot && onToggleSyncBothArms && (
                  <div
                    className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-[10px] ${
                      syncBothArms
                        ? 'bg-cyan-500/12 border-cyan-600/40 dark:border-cyan-500/45'
                        : 'bg-md-surface-low border-md-outline-variant'
                    }`}
                  >
                    <label
                      className="flex items-center gap-1.5 text-md-on-surface cursor-pointer"
                      title="Copia valores exactos (espejados o idénticos) al brazo opuesto sin sumar sobre valores antiguos."
                    >
                      <input
                        type="checkbox"
                        checked={syncBothArms}
                        onChange={onToggleSyncBothArms}
                        className="accent-cyan-500 w-3 h-3"
                      />
                      <span>
                        {syncBothArms
                          ? 'Brazos vinculados (copia exacta)'
                          : 'Editar ambos brazos a la vez'}
                      </span>
                      <InfoTip
                        title="Vincular ambos brazos"
                        text="Replica exactamente tus cambios hacia el brazo opuesto. «Espejo ↔» invierte ΔX, rotación y pivote horizontal (ideal en Frontal/Espalda 0); «Igual →» copia los mismos signos."
                      />
                    </label>
                    {syncBothArms && onToggleSyncArmsMirror && (
                      <button
                        type="button"
                        onClick={onToggleSyncArmsMirror}
                        className="px-1.5 py-0.5 rounded border border-cyan-600/35 dark:border-cyan-500/40 bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 hover:bg-cyan-500/25 cursor-pointer whitespace-nowrap"
                        title="Alternar entre copia exacta espejada (opuesto en X/rotación/pivote) o copia exacta en el mismo sentido"
                      >
                        {syncArmsMirror ? 'Espejo ↔' : 'Igual →'}
                      </button>
                    )}
                  </div>
                )}

                {/* Strict segment-separated live controls:
                    - Forearm segment: Prueba de ángulo de codo (vista previa) + Mano PSD (split)
                    - Whole arm / Upper-Arm: Uso en Escenas + Mano PSD (solo 1 pieza) */}
                {expr && onChangeExpr && (!selectedSlots || selectedSlots.length <= 1) && (() => {
                  const isRightArm = activeArmSide === 'Right';
                  const hasSplit = isRightArm
                    ? capabilities?.hasSplitArmsRight
                    : capabilities?.hasSplitArmsLeft;
                  const hands = (isRightArm ? capabilities?.handsRight : capabilities?.handsLeft) || [];
                  const handValue = isRightArm ? expr.handR : expr.handL;
                  const forearmRot = isRightArm ? expr.forearmRotR ?? 0 : expr.forearmRotL ?? 0;
                  const isBackView = ang === 'back34' || ang === 'back0';
                  const armEffectiveRule = resolveArmEffectiveRule(
                    rigDefinition,
                    ang,
                    poseId,
                    activeArmPoseInfo?.forearmPath,
                    pass,
                    isBackView,
                    false,
                    activeArmPoseInfo?.upperArmPath,
                    activeArmSide,
                    activeArmPoseInfo?.label
                  );
                  const intentOverride =
                    rigDefinition?.armPoseIntents?.[getArmPoseRuleKey(activeArmSide, poseId)];
                  const currentIntent =
                    intentOverride?.intent ??
                    (activeArmPoseInfo ? detectArmPoseIntent(activeArmPoseInfo) : undefined);

                  const showElbowTest = Boolean(hasSplit && isEditingForearmSegment);
                  const showHandSelect =
                    hands.length > 0 &&
                    (activeArmPoseInfo?.isSplit ? isEditingForearmSegment : true);
                  const showSceneIntent = Boolean(
                    onUpdateArmIntent && activeArmPoseInfo && !isEditingForearmSegment
                  );

                  if (!showElbowTest && !showHandSelect && !showSceneIntent) return null;

                  return (
                    <div className="pt-2 border-t border-md-outline-variant space-y-2">
                      {showElbowTest && (
                        <label className="block space-y-1">
                          <div className="flex justify-between text-[10px]">
                            <span className="text-md-on-surface">
                              Prueba de ángulo de codo <span className="text-md-on-surface-variant">(vista previa)</span>
                            </span>
                            <span className="font-mono tabular-nums text-md-primary">
                              {forearmRot}°
                            </span>
                          </div>
                          <input
                            type="range"
                            min={armEffectiveRule.forearmRotMinDeg ?? -90}
                            max={armEffectiveRule.forearmRotMaxDeg ?? 90}
                            step={1}
                            value={forearmRot}
                            onChange={(e) => {
                              const splitId =
                                (capabilities &&
                                  resolveSplitArmPoseId(
                                    capabilities,
                                    activeArmSide,
                                    poseId,
                                    pass
                                  )) ||
                                poseId;
                              const val = parseFloat(e.target.value);
                              onChangeExpr(
                                isRightArm
                                  ? { armR: splitId as ArmPoseCode, forearmRotR: val }
                                  : { armL: splitId as ArmPoseCode, forearmRotL: val }
                              );
                            }}
                            className="studio-slider"
                          />
                        </label>
                      )}

                      {showHandSelect && (
                        <label className="block space-y-1">
                          <span className="text-[10px] text-md-on-surface-variant block">
                            Mano {isRightArm ? 'Derecha' : 'Izquierda'} (PSD)
                          </span>
                          <select
                            value={
                              capabilities && isSplitArmPose(capabilities, activeArmSide, poseId)
                                ? handValue || hands[0]
                                : handValue || ''
                            }
                            onChange={(e) =>
                              onChangeExpr(
                                isRightArm
                                  ? { handR: e.target.value || undefined }
                                  : { handL: e.target.value || undefined }
                              )
                            }
                            className="w-full px-2 py-1 text-xs bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface"
                          >
                            {capabilities && !isSplitArmPose(capabilities, activeArmSide, poseId) && (
                              <option value="">Integrada en dibujo de brazo</option>
                            )}
                            {hands.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      {showSceneIntent && activeArmPoseInfo && onUpdateArmIntent && (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 text-[10px]">
                            <span className="text-md-on-surface-variant shrink-0">Uso en Escenas:</span>
                            <select
                              value={currentIntent || ''}
                              onChange={(e) => {
                                const nextIntent = (e.target.value || undefined) as
                                  | StandardArmIntent
                                  | undefined;
                                onUpdateArmIntent(
                                  activeArmSide,
                                  activeArmPoseInfo.id,
                                  nextIntent,
                                  intentOverride?.label
                                );
                              }}
                              className="px-1.5 py-0.5 text-[10px] bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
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
                                value={intentOverride?.label ?? ''}
                                placeholder={ARM_INTENT_LABELS[currentIntent]}
                                onChange={(e) =>
                                  onUpdateArmIntent(
                                    activeArmSide,
                                    activeArmPoseInfo.id,
                                    currentIntent,
                                    e.target.value
                                  )
                                }
                                title="Etiqueta editable para esta intención en este personaje"
                                className="flex-1 min-w-0 px-1.5 py-0.5 text-[10px] bg-md-surface-low border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </>
            );
          })()}
        </div>
      )}

      {/* Contextual Rig Config Options (only persistent rig rules + link to Posturas y Física) */}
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
        const showLegsOpts = activeList.includes('legs');
        const showHairOpts = activeList.some(
          (s) =>
            s === 'frontHair' ||
            s === 'backHair' ||
            s === 'middleLock' ||
            s === 'sideHairRight' ||
            s === 'sideHairLeft'
        );
        const showCloakOpts = Boolean(capabilities?.hasCloak) && activeList.includes('cloak');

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
          !showGroupShirtParallax &&
          !showGroupTorsoShadow &&
          !showBodyPitchCervical &&
          !showLegsOpts &&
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
          <div className="p-2.5 rounded-lg bg-md-surface-low border border-md-outline-variant space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-md-on-surface">
                {isGroupEdit
                  ? 'Ajustes generales del grupo'
                  : showLegsOpts
                    ? 'Opciones de Piernas'
                    : showNeckOpts
                      ? 'Opciones de Cuello'
                      : showGroupTorsoShadow
                        ? 'Opciones de Torso'
                        : 'Pruebas y física en vivo'}
              </span>
              {isGroupEdit && (
                <span className="text-[10px] text-md-on-surface-variant">Edición conjunta</span>
              )}
            </div>

            {showNeckOpts && (
              <label className="flex items-center gap-2 text-[11px] text-md-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={expr.shadowFollow}
                  onChange={(e) => onChangeExpr({ shadowFollow: e.target.checked })}
                  className="rounded border-md-outline bg-md-surface-lowest text-md-primary focus:ring-0"
                />
                Sombra del cuello sigue a la cabeza
              </label>
            )}

            {showGroupShirtParallax && (
              <div className="space-y-2 pt-1 border-t border-md-outline-variant/70 first:pt-0 first:border-t-0">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-md-on-surface">
                    {collarIsVertical
                      ? 'Paralaje vertical cuello de camisa'
                      : 'Paralaje horizontal cuello de camisa'}{' '}
                    ({extreme === 'zero' ? 'Pose 0' : extreme === 'plus1' ? '+1' : '−1'})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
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
                        className="text-[10px] text-amber-700 dark:text-amber-300 hover:text-amber-800 dark:hover:text-amber-200 cursor-pointer"
                      >
                        0px
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="range"
                  min={-35}
                  max={35}
                  step={0.5}
                  value={collarParallaxPx}
                  onChange={(e) => {
                    const offset = parseFloat(e.target.value);
                    onUpdateTransform(
                      collarAxis,
                      extreme,
                      'shirtBack',
                      collarIsVertical
                        ? { dy: Math.round((collarFrontT.dy + offset) * 100) / 100 }
                        : { dx: Math.round((collarFrontT.dx + offset) * 100) / 100 }
                    );
                  }}
                  className="studio-slider"
                />
              </div>
            )}

            {showGroupTorsoShadow && (
              <div className="space-y-2 pt-1 border-t border-md-outline-variant/70 first:pt-0 first:border-t-0">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-md-on-surface">
                    {collarIsVertical ? 'Sombra del torso (Y)' : 'Sombra del torso (X)'} (
                    {extreme === 'zero' ? 'Pose 0' : extreme === 'plus1' ? '+1' : '−1'})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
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
                        className="text-[10px] text-amber-700 dark:text-amber-300 hover:text-amber-800 dark:hover:text-amber-200 cursor-pointer"
                      >
                        0px
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="range"
                  min={-80}
                  max={80}
                  step={0.5}
                  value={torsoShadowOffsetPx}
                  onChange={(e) => {
                    const offset = parseFloat(e.target.value);
                    onUpdateTransform(
                      collarAxis,
                      extreme,
                      'torsoShadow',
                      collarIsVertical ? { dy: offset } : { dx: offset }
                    );
                  }}
                  className="studio-slider"
                />
              </div>
            )}

            {showBodyPitchCervical && extreme !== 'zero' && onUpdateBodyPitchCervical && (
              <div className="space-y-2.5 pt-2 border-t border-cyan-600/30 dark:border-cyan-500/25 first:pt-0 first:border-t-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-cyan-800 dark:text-cyan-200">
                    Ajuste cervical en inclinación ({extreme === 'plus1' ? '+1 adelante' : '−1 atrás'})
                  </span>
                  {(Math.abs(cervicalDx) > 0.1 || Math.abs(cervicalDy) > 0.1 || cervicalScaleY !== 100) && (
                    <button
                      type="button"
                      onClick={() => onUpdateBodyPitchCervical(extreme, { dx: 0, dy: 0, scaleY: 1 })}
                      className="text-[10px] text-amber-700 dark:text-amber-300 hover:text-amber-800 dark:hover:text-amber-200 cursor-pointer"
                    >
                      Reiniciar
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-md-on-surface-variant leading-snug">
                  Mueve el cuello y la cabeza juntos respecto al torso sin tocar las poses de Cabeza (Yaw/Pitch).
                </p>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-md-on-surface">Bajar / subir cuello + cabeza (ΔY)</span>
                    <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                      {cervicalDy > 0 ? `+${cervicalDy}` : cervicalDy}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-60}
                    max={60}
                    step={0.5}
                    value={cervicalDy}
                    onChange={(e) => onUpdateBodyPitchCervical(extreme, { dy: parseFloat(e.target.value) })}
                    className="studio-slider"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-md-on-surface">Altura del cuello (H%)</span>
                    <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300">{cervicalScaleY}%</span>
                  </div>
                  <input
                    type="range"
                    min={70}
                    max={120}
                    step={1}
                    value={cervicalScaleY}
                    onChange={(e) =>
                      onUpdateBodyPitchCervical(extreme, { scaleY: parseFloat(e.target.value) / 100 })
                    }
                    className="studio-slider"
                  />
                </div>
                <div className="pt-1 border-t border-md-outline-variant/70">
                  <button
                    type="button"
                    onClick={() => setCervicalFineOpen((v) => !v)}
                    className="w-full flex items-center justify-between gap-2 py-1 text-[11px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                  >
                    <span className="flex items-center gap-1">
                      {cervicalFineOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                      <span>Ajuste fino · desplazamiento horizontal (ΔX)</span>
                    </span>
                    <span className="font-mono text-[10px] text-cyan-700 dark:text-cyan-300">
                      {Math.abs(cervicalDx) > 0.1 ? `${cervicalDx > 0 ? `+${cervicalDx}` : cervicalDx}px` : '0px'}
                    </span>
                  </button>
                  {cervicalFineOpen && (
                    <div className="space-y-1 pt-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-md-on-surface">Desplazar cuello + cabeza (ΔX)</span>
                        <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                          {cervicalDx > 0 ? `+${cervicalDx}` : cervicalDx}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-60}
                        max={60}
                        step={0.5}
                        value={cervicalDx}
                        onChange={(e) => onUpdateBodyPitchCervical(extreme, { dx: parseFloat(e.target.value) })}
                        className="studio-slider"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {showLegsOpts && (
              <div className="space-y-1.5 pt-1 border-t border-md-outline-variant/70 first:pt-0 first:border-t-0">
                <span className="text-[11px] text-md-on-surface block">Vista de Piernas</span>
                <div className="flex flex-wrap gap-1 p-1 bg-md-surface-lowest border border-md-outline-variant rounded-md">
                  {(
                    [
                      { id: 'auto' as const, lbl: 'Auto', show: true },
                      { id: 'front' as const, lbl: 'Frontal 0', show: true },
                      { id: 'q3' as const, lbl: '3/4', show: true },
                      { id: 'side' as const, lbl: 'Perfil 90°', show: Boolean(capabilities?.hasLegsSide) },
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
                        className={`flex-1 min-w-[54px] py-1 px-1.5 text-[11px] rounded transition-colors cursor-pointer whitespace-nowrap ${
                          expr.legsMode === opt.id ||
                          (opt.id === 'q3' && expr.legsMode === 'side' && !capabilities?.hasLegsSide)
                            ? 'bg-md-primary text-md-on-primary font-medium'
                            : 'text-md-on-surface-variant hover:text-md-on-surface'
                        }`}
                      >
                        {opt.lbl}
                      </button>
                    ))}
                </div>
              </div>
            )}

            {hasPhysicsShortcut && onJumpToPhysicsTab && (
              <button
                type="button"
                onClick={onJumpToPhysicsTab}
                className="w-full py-1.5 px-2.5 text-[11px] font-medium rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface transition-colors cursor-pointer text-left flex items-center justify-between"
              >
                <span>Probar física, sombra y balanceo en vivo</span>
                <span className="text-md-primary">Posturas y Física →</span>
              </button>
            )}
          </div>
        );
      })()}

      {/* Configurable Parent-Child Hierarchy (hidden on multi-select, neck-in-body & Forearm) */}
      {onUpdateParentRule && !isGenericMultiSelect && !isNeckInBodyAxis && !isEditingForearmSegment && (
        <div className="p-2.5 rounded-lg bg-md-surface-low border border-md-outline-variant space-y-2.5">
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
            const isAdditive = rigDefinition?.hierarchyCompensation === 'additive_from_bind';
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
                    <span className="text-[11px] font-semibold text-md-on-surface whitespace-nowrap">
                      Jerarquía Padre–Hijo
                    </span>
                    <InfoTip
                      title="Jerarquía Padre–Hijo"
                      text="Permite que esta pieza siga los movimientos del padre elegido (Global para todas las vistas, o Solo esta vista si necesitas un anclaje especial en 3/4 o Perfil)."
                    />
                    <span className="text-[10px] text-md-on-surface-variant truncate">
                      ·{' '}
                      {hasViewOverride
                        ? `Vista ${HEAD_ANGLE_LABELS[ang]}`
                        : isOverridden
                          ? 'Global'
                          : 'Predefinido'}
                    </span>
                  </div>
                  {canResetCurrentScope && (
                    <button
                      type="button"
                      onClick={() => onUpdateParentRule(effectiveSlot, null, hierarchyScope)}
                      className="text-[10px] text-amber-700 dark:text-amber-300/90 hover:text-amber-800 dark:hover:text-amber-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {hierarchyScope === 'view'
                        ? 'Quitar override vista'
                        : 'Restaurar predefinido'}
                    </button>
                  )}
                </div>

                {/* Scope selector: Global vs Current View */}
                <div className="grid grid-cols-2 gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded">
                  <button
                    type="button"
                    onClick={() => setHierarchyScope('global')}
                    className={`py-1 px-1.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                      hierarchyScope === 'global'
                        ? 'bg-md-secondary-container text-md-on-secondary-container'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    Todas las vistas
                  </button>
                  <button
                    type="button"
                    onClick={() => setHierarchyScope('view')}
                    className={`py-1 px-1.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                      hierarchyScope === 'view'
                        ? 'bg-md-primary text-md-on-primary'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    Solo {HEAD_ANGLE_LABELS[ang]}
                    {hasViewOverride ? ' *' : ''}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <label
                    htmlFor="slot-parent-select"
                    className="text-[11px] text-md-on-surface-variant shrink-0"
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
                    className="flex-1 min-w-0 px-2 py-1 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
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
                      ).map(([flag, lbl]) => (
                        <label
                          key={flag}
                          className="flex items-center gap-1.5 text-[11px] text-md-on-surface cursor-pointer select-none"
                        >
                          <input
                            type="checkbox"
                            checked={curRule.inheritance[flag]}
                            onChange={(e) =>
                              applyRule({
                                ...curRule,
                                inheritance: {
                                  ...curRule.inheritance,
                                  [flag]: e.target.checked,
                                },
                              })
                            }
                            className="rounded border-md-outline bg-md-surface-lowest text-md-primary focus:ring-0"
                          />
                          <span>{lbl}</span>
                        </label>
                      ))}
                    </div>

                    {/* Socket Anchor Config (Auto vs Manual) */}
                    <div className="pt-2 border-t border-md-outline-variant/80 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] text-md-on-surface whitespace-nowrap">
                          Anclaje (Socket)
                          <InfoTip
                            title="Anclaje (Socket)"
                            text="Auto pivota desde el centro del padre. Manual te deja fijar un punto exacto X/Y dentro de la silueta del padre (ideal para hombros, cola o accesorios)."
                          />
                        </span>
                        <div className="flex items-center gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded">
                          <button
                            type="button"
                            onClick={() =>
                              applyRule({
                                ...curRule,
                                socket: { mode: 'auto' },
                              })
                            }
                            className={`px-2 py-0.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                              socketMode === 'auto'
                                ? 'bg-md-secondary-container text-md-on-secondary-container'
                                : 'text-md-on-surface-variant hover:text-md-on-surface'
                            }`}
                          >
                            Auto
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              applyRule({
                                ...curRule,
                                socket: {
                                  mode: 'manual',
                                  parentAnchorNorm: { ...anchorNorm },
                                },
                              })
                            }
                            className={`px-2 py-0.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                              socketMode === 'manual'
                                ? 'bg-emerald-600 text-white'
                                : 'text-md-on-surface-variant hover:text-md-on-surface'
                            }`}
                          >
                            Manual
                          </button>
                        </div>
                      </div>

                      {socketMode === 'manual' && (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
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
                                className="py-1 text-[10px] rounded bg-md-surface-container hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant transition-colors cursor-pointer whitespace-nowrap"
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-md-on-surface-variant">Ancla X en Padre</span>
                              <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                                {anchorXPct}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={anchorXPct}
                              onChange={(e) =>
                                applyRule({
                                  ...curRule,
                                  socket: {
                                    mode: 'manual',
                                    parentAnchorNorm: {
                                      x: Number(e.target.value) / 100,
                                      y: anchorNorm.y,
                                    },
                                  },
                                })
                              }
                              className="studio-slider"
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-md-on-surface-variant">Ancla Y en Padre</span>
                              <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                                {anchorYPct}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={anchorYPct}
                              onChange={(e) =>
                                applyRule({
                                  ...curRule,
                                  socket: {
                                    mode: 'manual',
                                    parentAnchorNorm: {
                                      x: anchorNorm.x,
                                      y: Number(e.target.value) / 100,
                                    },
                                  },
                                })
                              }
                              className="studio-slider"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {onUpdateHierarchyMode && (
                  <label
                    title="Activo: los hijos heredan también los extremos Yaw/Pitch/Body ±1 del padre. Desactivado: protege poses ±1 pre-calibradas heredando Pose 0, squash y re-emparentados."
                    className="flex items-center gap-1.5 pt-1.5 border-t border-md-outline-variant/80 text-[10px] text-md-on-surface-variant cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={isAdditive}
                      onChange={(e) =>
                        onUpdateHierarchyMode(
                          e.target.checked ? 'additive_from_bind' : 'socket_deltas_only'
                        )
                      }
                      className="rounded border-md-outline bg-md-surface-lowest text-md-primary focus:ring-0"
                    />
                    <span className="flex-1">Heredar también poses ±1 del padre (modo estricto)</span>
                    <InfoTip
                      title="Modo estricto de herencia ±1"
                      text="Si está activo, los hijos suman los extremos −1/+1 del padre. Si está desactivado, protege tus calibraciones ±1 ya hechas y solo hereda Pose 0, squash y anclajes."
                    />
                  </label>
                )}

                {onUpdateClipToHeadBase &&
                  (effectiveSlot === 'faceHair' || effectiveSlot === 'mole') && (
                    <label
                      title="Recorta esta capa usando la silueta de la Cabeza Base para que nunca se salga hacia el cuello ni fuera del contorno en 3/4 o diagonales. Desactívalo si el personaje lleva barba larga colgante."
                      className="flex items-center gap-1.5 pt-1.5 border-t border-md-outline-variant/80 text-[10px] text-md-on-surface cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={
                          effectiveSlot === 'faceHair'
                            ? rigDefinition?.clipToHeadBase?.faceHair ?? true
                            : rigDefinition?.clipToHeadBase?.mole ?? false
                        }
                        onChange={(e) =>
                          onUpdateClipToHeadBase(
                            effectiveSlot as 'faceHair' | 'mole',
                            e.target.checked
                          )
                        }
                        className="rounded border-md-outline bg-md-surface-lowest text-md-primary focus:ring-0"
                      />
                      <span className="flex-1">
                        Recortar a la silueta de la Cabeza Base
                        {effectiveSlot === 'faceHair' ? ' (desactivar para barba larga)' : ''}
                      </span>
                      <InfoTip
                        title="Recorte a Cabeza Base"
                        text="Usa la forma de la cabeza como máscara para evitar que el vello facial o lunar sobresalgan hacia el cuello en giros 3/4. Desactívalo si usa barba larga colgante."
                      />
                    </label>
                  )}
              </>
            );
          })()}
        </div>
      )}

      {!isGenericMultiSelect && !isNeckInBodyAxis && !(isArmSlot && activeArmPoseInfo?.isSplit && activeArmEditTarget === 'forearm') && (
        <>
          {/* 9-Point Pivot Anchor */}
          <div className="space-y-2 pb-3 border-b border-md-outline-variant/80">
            <div className="text-xs font-medium text-md-on-surface">Pivote de Transformación (Ancla)</div>
            <Pivot9Selector
              value={currentTransform.pivot9}
              onChange={(pivot9) => update({ pivot9 })}
            />
          </div>

          {/* Translation, Scale, Rotation Sliders (Strict Non-Destructive Axis Filter on -1/+1) */}
          <div className="space-y-3 pb-3 border-b border-md-outline-variant/80">
            {(isHorizontalAxis || extreme === 'zero') && (
              <>
                <SliderRow
                  label="Desplazamiento Horizontal (ΔX)"
                  value={currentTransform.dx}
                  min={-90}
                  max={90}
                  step={0.5}
                  unit="px"
                  onChange={(dx) => update({ dx })}
                  comparison={
                    compareEnabled
                      ? buildSlotSliderComparison({
                          id: `pc:${effectiveSlot}:dx`,
                          label: `${getSlotMeta(effectiveSlot, customSlots, ang).label.split(' (')[0]} · ΔX`,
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
                      ? 'Compresión horizontal Frontal (W%)'
                      : effectiveSlot === 'farEye' || effectiveSlot === 'farBrow'
                        ? ang === 'fr'
                          ? 'Anchura Ojo/Ceja Der (W%)'
                          : 'Anchura Ojo/Ceja Lejana (W%)'
                        : 'Escala Horizontal · Encoger / Ensanchar (W%)'
                  }
                  value={currentTransform.scaleX}
                  min={0.55}
                  max={1.45}
                  step={0.005}
                  unit="%"
                  displayValue={(currentTransform.scaleX * 100).toFixed(1)}
                  onChange={(scaleX) => update({ scaleX })}
                  comparison={
                    compareEnabled
                      ? buildSlotSliderComparison({
                          id: `pc:${effectiveSlot}:sx`,
                          label: `${getSlotMeta(effectiveSlot, customSlots, ang).label.split(' (')[0]} · W%`,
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
                  label="Desplazamiento Vertical (ΔY)"
                  value={currentTransform.dy}
                  min={-90}
                  max={90}
                  step={0.5}
                  unit="px"
                  onChange={(dy) => update({ dy })}
                  comparison={
                    compareEnabled
                      ? buildSlotSliderComparison({
                          id: `pc:${effectiveSlot}:dy`,
                          label: `${getSlotMeta(effectiveSlot, customSlots, ang).label.split(' (')[0]} · ΔY`,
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
                  label="Escala Vertical (H%)"
                  value={currentTransform.scaleY}
                  min={0.7}
                  max={1.3}
                  step={0.005}
                  unit="%"
                  displayValue={(currentTransform.scaleY * 100).toFixed(1)}
                  onChange={(scaleY) => update({ scaleY })}
                  comparison={
                    compareEnabled
                      ? buildSlotSliderComparison({
                          id: `pc:${effectiveSlot}:sy`,
                          label: `${getSlotMeta(effectiveSlot, customSlots, ang).label.split(' (')[0]} · H%`,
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
              label={isArmSlot && isVerticalAxis ? 'Follow-through hombro (°)' : 'Rotación'}
              value={currentTransform.rotation}
              min={-25}
              max={25}
              step={0.2}
              unit="°"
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
          <div className="space-y-2.5 pb-3 border-b border-md-outline-variant/80">
            {extreme === 'zero' ? (
              <div className="text-[11px] text-emerald-800 dark:text-emerald-300/90 bg-emerald-500/12 border border-emerald-600/35 dark:border-emerald-500/25 rounded px-2.5 py-2 leading-relaxed">
                Pose neutra de referencia (valor <span className="font-mono font-semibold">0</span>).
                Los extremos −1 y +1 interpolan suavemente partiendo desde este ajuste.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1 text-xs font-medium text-md-on-surface" htmlFor="interp-curve-select">
                    <span>Curva de Interpolación (0 → {extreme === 'plus1' ? '+1' : '−1'})</span>
                    <InfoTip
                      title="Curva de Interpolación"
                      text="Define cómo avanza la pieza entre 0 y el extremo: Smoothstep simula volumen cilíndrico en cabezas 2.5D; Lineal es uniforme; Ease Out acelera al inicio; Dos etapas permite ajustar el punto medio 0.5."
                    />
                  </label>
                  <select
                    id="interp-curve-select"
                    value={currentTransform.curve}
                    onChange={(e) => update({ curve: e.target.value as InterpCurve })}
                    className="px-2 py-1 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                  >
                    <option value="smoothstep">Suave cilíndrica (Smoothstep)</option>
                    <option value="linear">Lineal uniforme</option>
                    <option value="easeOut">Desaceleración (Ease Out)</option>
                    <option value="twoStage">Dos etapas (punto 0.5)</option>
                  </select>
                </div>

                {currentTransform.curve === 'twoStage' && (
                  <SliderRow
                    label="Progreso en punto medio (0.5)"
                    value={currentTransform.midRatio}
                    min={0.1}
                    max={0.9}
                    step={0.05}
                    unit="%"
                    displayValue={(currentTransform.midRatio * 100).toFixed(0)}
                    onChange={(midRatio) => update({ midRatio })}
                  />
                )}
              </>
            )}
          </div>

          {/* Layer PNG Swap / Cross-view Share (moved from Outliner footer into Inspector) */}
          {!unifiedPair && layerMapping && (onReplaceLayerPng || onOpenLayerPicker) && (
            <div className="p-2.5 rounded-lg bg-md-surface-low border border-md-outline-variant space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-md-on-surface truncate">
                  Imagen de capa (PNG / PSD)
                </span>
                <span className="text-[10px] text-md-on-surface-variant shrink-0">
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

              <div title={layerMapping.overrideKey} className="text-[10px] text-md-on-surface-variant truncate">
                Destino:{' '}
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
                      className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] font-medium rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        {layerMapping.node ? 'Reemplazar PNG' : 'Añadir PNG a esta pose'}
                      </span>
                    </button>
                    {layerMapping.override && onRestoreLayerOrigin && (
                      <button
                        type="button"
                        onClick={onRestoreLayerOrigin}
                        title="Restaurar capa original del PSD"
                        className="p-1.5 rounded border border-amber-600/35 dark:border-amber-500/40 bg-amber-500/12 hover:bg-amber-500/20 text-amber-800 dark:text-amber-200 cursor-pointer shrink-0"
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
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] bg-md-surface-lowest hover:bg-md-surface-container border border-md-outline-variant rounded text-md-on-surface cursor-pointer"
                  title="Abrir selector visual con miniaturas del PSD o subir PNG"
                >
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    <Layers className="w-3.5 h-3.5 text-md-primary shrink-0" />
                    <span className="truncate">
                      {layerMapping.override?.sourceRawPath
                        ? layerMapping.override.sourceRawPath
                        : 'Compartir desde otra vista o capa…'}
                    </span>
                  </span>
                  <span className="text-[10px] text-md-primary shrink-0">Elegir</span>
                </button>
              )}
            </div>
          )}

          {/* Technical Rigging Note for JSON (collapsed by default) */}
          <div className="pt-1 border-t border-md-outline-variant/70">
            <button
              type="button"
              onClick={() => setNoteOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 py-1 text-[11px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                {noteOpen ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
                <span>Nota técnica para exportación JSON / IA</span>
              </span>
              {currentTransform.note?.trim() && (
                <span className="text-[10px] text-md-primary">Con nota</span>
              )}
            </button>
            {noteOpen && (
              <textarea
                id="slot-rig-note"
                rows={2}
                value={currentTransform.note || ''}
                placeholder={meta.tip}
                onChange={(e) => update({ note: e.target.value })}
                className="mt-1.5 w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary resize-none"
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
          <div className="pt-2 border-t border-md-outline-variant/70">
            <button
              type="button"
              onClick={() => setBridgePosesOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 py-1 text-[11px] text-md-on-surface hover:text-md-primary cursor-pointer"
            >
              <span className="flex items-center gap-1.5 font-medium">
                {bridgePosesOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-md-on-surface-variant" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-md-on-surface-variant" />
                )}
                <span>Poses puente entre vistas (Limitada)</span>
                <InfoTip
                  title="Poses puente (Animación Limitada)"
                  text="En Escenas con estilo Limitada (2s/3s), inserta un frame intermedio breve al cambiar entre vistas (p. ej. Frontal → 3/4) para suavizar el corte sin interpolar todo el camino."
                />
              </span>
              <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
                {customCount > 0 ? `${customCount} config.` : `${pairs.length} pares`}
              </span>
            </button>

            {bridgePosesOpen && (
              <div className="mt-2 space-y-2">
                <p className="text-[10px] text-md-on-surface-variant leading-snug">
                  Define el dibujo intermedio al cambiar entre Frontal, 3/4, Perfil o Espalda en <span className="text-md-on-surface font-medium">smear_turn</span>, <span className="text-md-on-surface font-medium">anticipate_squash</span> o <span className="text-md-on-surface font-medium">soft_ease</span>. Si el personaje viene inclinado en <span className="text-md-on-surface font-medium">Pitch</span>, <span className="text-md-on-surface font-medium">Automático</span> lo conserva en doble eje durante el giro.
                </p>

                <div className="space-y-2">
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
                        className="p-2 rounded bg-md-surface-low border border-md-outline-variant space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-md-on-surface truncate">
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
                                className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] rounded bg-md-surface-container hover:bg-md-surface-high text-cyan-700 dark:text-cyan-300 border border-md-outline-variant cursor-pointer"
                              >
                                <Eye className="w-2.5 h-2.5" />
                                Ver
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded">
                          {(
                            [
                              ['auto', 'Automático'],
                              ['custom', 'Personalizado'],
                              ['off', 'Desactivado'],
                            ] as const
                          ).map(([opt, lbl]) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => {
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
                              className={`py-1 px-1 text-[10px] font-medium rounded transition-colors cursor-pointer truncate ${
                                mode === opt
                                  ? opt === 'off'
                                    ? 'bg-md-secondary-container text-md-on-secondary-container'
                                    : 'bg-md-primary text-md-on-primary'
                                  : 'text-md-on-surface-variant hover:text-md-on-surface'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>

                        {mode === 'auto' && resolved && (
                          <div className="text-[10px] text-md-on-surface-variant font-mono tabular-nums">
                            Puente: {HEAD_ANGLE_LABELS[resolved.ang]} · Yaw{' '}
                            {resolved.yaw > 0 ? `+${resolved.yaw.toFixed(2)}` : resolved.yaw.toFixed(2)}{' '}
                            · Body{' '}
                            {resolved.bodyTurn > 0
                              ? `+${resolved.bodyTurn.toFixed(2)}`
                              : resolved.bodyTurn.toFixed(2)}{' '}
                            · Pitch: escena
                          </div>
                        )}

                        {mode === 'off' && (
                          <div className="text-[10px] text-md-on-surface-variant/80">
                            Corte directo sin dibujo intermedio.
                          </div>
                        )}

                        {mode === 'custom' && (
                          <div className="space-y-2 pt-1 border-t border-md-outline-variant/80">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="text-md-on-surface">Giro cabeza (Yaw)</span>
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
                                    className="px-1 py-px text-[9px] font-mono rounded bg-md-surface-container hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant cursor-pointer"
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
                                    className="px-1 py-px text-[9px] font-mono rounded bg-md-surface-container hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant cursor-pointer"
                                  >
                                    +1
                                  </button>
                                  <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300 w-10 text-right">
                                    {customYaw > 0 ? `+${customYaw.toFixed(2)}` : customYaw.toFixed(2)}
                                  </span>
                                </div>
                              </div>
                              <input
                                type="range"
                                min={-1}
                                max={1}
                                step={0.05}
                                value={customYaw}
                                onChange={(e) =>
                                  updatePairConfig(pairKey, {
                                    mode: 'custom',
                                    yaw: parseFloat(e.target.value),
                                    bodyTurn: customBodyTurn,
                                    ...(typeof customPitch === 'number' ? { pitch: customPitch } : {}),
                                    ...(typeof customBodyPitch === 'number'
                                      ? { bodyPitch: customBodyPitch }
                                      : {}),
                                  })
                                }
                                className="studio-slider"
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="text-md-on-surface">Giro cuerpo (Body)</span>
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
                                    className="px-1 py-px text-[9px] font-mono rounded bg-md-surface-container hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant cursor-pointer"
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
                                    className="px-1 py-px text-[9px] font-mono rounded bg-md-surface-container hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant cursor-pointer"
                                  >
                                    +1
                                  </button>
                                  <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300 w-10 text-right">
                                    {customBodyTurn > 0
                                      ? `+${customBodyTurn.toFixed(2)}`
                                      : customBodyTurn.toFixed(2)}
                                  </span>
                                </div>
                              </div>
                              <input
                                type="range"
                                min={-1}
                                max={1}
                                step={0.05}
                                value={customBodyTurn}
                                onChange={(e) =>
                                  updatePairConfig(pairKey, {
                                    mode: 'custom',
                                    yaw: customYaw,
                                    bodyTurn: parseFloat(e.target.value),
                                    ...(typeof customPitch === 'number' ? { pitch: customPitch } : {}),
                                    ...(typeof customBodyPitch === 'number'
                                      ? { bodyPitch: customBodyPitch }
                                      : {}),
                                  })
                                }
                                className="studio-slider"
                              />
                            </div>

                            <div className="space-y-1 pt-1 border-t border-md-outline-variant/60">
                              <div className="flex items-center justify-between text-[10px] gap-2">
                                <span className="text-md-on-surface">Pitch cabeza en puente</span>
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
                                  className="px-1.5 py-px text-[9px] rounded border border-md-outline-variant bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer"
                                >
                                  {typeof customPitch === 'number' ? 'Usar de escena' : 'Fijar Pitch'}
                                </button>
                              </div>
                              {typeof customPitch === 'number' ? (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[10px]">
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
                                          className="px-1 py-px text-[9px] font-mono rounded bg-md-surface-container hover:bg-md-surface-high text-md-on-surface border border-md-outline-variant cursor-pointer"
                                        >
                                          {pv > 0 ? '+1' : pv}
                                        </button>
                                      ))}
                                      <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300 w-10 text-right">
                                        {customPitch > 0
                                          ? `+${customPitch.toFixed(2)}`
                                          : customPitch.toFixed(2)}
                                      </span>
                                    </div>
                                  </div>
                                  <input
                                    type="range"
                                    min={-1}
                                    max={1}
                                    step={0.05}
                                    value={customPitch}
                                    onChange={(e) =>
                                      updatePairConfig(pairKey, {
                                        mode: 'custom',
                                        yaw: customYaw,
                                        bodyTurn: customBodyTurn,
                                        pitch: parseFloat(e.target.value),
                                        ...(typeof customBodyPitch === 'number'
                                          ? { bodyPitch: customBodyPitch }
                                          : {}),
                                      })
                                    }
                                    className="studio-slider"
                                  />
                                </div>
                              ) : (
                                <div className="text-[10px] text-md-on-surface-variant">
                                  Conserva automáticamente el Pitch activo en la escena.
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
                : 'Propuesta IA aplicada. Pulsa «Auto-rig −1 y +1» para regenerar el giro.'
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
          <div className="pt-2 border-t border-md-outline-variant/70">
            <button
              type="button"
              onClick={() => setTurnCalibOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 py-1 text-[11px] text-md-on-surface hover:text-md-primary cursor-pointer"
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
                  text="Ajusta cuánto se desplazan cabello, orejas, rasgos y ojos al usar Auto-rig según las proporciones reales del dibujo de este personaje."
                />
              </span>
              <span className="flex items-center gap-1.5 text-[10px] font-mono tabular-nums text-md-on-surface-variant">
                {(poseWarnings.length > 0 || auditReport.usesFallbacks) && (
                  <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                {isCustomCalib
                  ? `${turnCalib.globalIntensity.toFixed(2)}×`
                  : `${auditReport.measuredCount}/${auditReport.pieces.length}`}
              </span>
            </button>

            {turnCalibOpen && (
              <div className="mt-2 space-y-2.5">
                {/* Load-time calibration report */}
                <div className="p-2 rounded bg-md-surface-low border border-md-outline-variant space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="flex items-center gap-1 font-medium text-md-on-surface">
                      {auditReport.usesFallbacks ? (
                        <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                      <span>
                        Medidas reales en {HEAD_ANGLE_LABELS[ang]}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-md-on-surface-variant">
                      {auditReport.measuredCount} med. · {auditReport.fallbackCount} res.
                    </span>
                  </div>
                  {auditReport.usesFallbacks && (
                    <p className="text-[10px] text-amber-800 dark:text-amber-200/90 leading-snug">
                      Piezas con medida de reserva:{' '}
                      {fallbackPieces.map((p) => p.label).join(', ')}.
                    </p>
                  )}
                </div>

                {/* Global & group multipliers */}
                {onUpdateTurnCalibrationProfile && (
                  <div className="p-2 rounded bg-md-surface-low border border-md-outline-variant space-y-2">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-md-on-surface font-medium">Intensidad global</span>
                        <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                          {turnCalib.globalIntensity.toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={TURN_CALIBRATION_BOUNDS.min}
                        max={TURN_CALIBRATION_BOUNDS.max}
                        step={0.05}
                        value={turnCalib.globalIntensity}
                        onChange={(e) =>
                          updateCalib({ globalIntensity: parseFloat(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-x-2.5 gap-y-1.5 pt-1 border-t border-md-outline-variant/80">
                      {(['hair', 'ears', 'faceFeatures', 'eyes'] as TurnCalibrationGroupId[]).map(
                        (gid) => (
                          <label key={gid} className="space-y-0.5">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-md-on-surface-variant truncate">
                                {TURN_CALIBRATION_GROUP_LABELS[gid]}
                              </span>
                              <span className="font-mono tabular-nums text-md-on-surface">
                                {turnCalib.groups[gid].toFixed(2)}×
                              </span>
                            </div>
                            <input
                              type="range"
                              min={TURN_CALIBRATION_BOUNDS.min}
                              max={TURN_CALIBRATION_BOUNDS.max}
                              step={0.05}
                              value={turnCalib.groups[gid]}
                              onChange={(e) =>
                                updateCalib({
                                  groups: {
                                    ...turnCalib.groups,
                                    [gid]: parseFloat(e.target.value),
                                  },
                                })
                              }
                              className="studio-slider"
                            />
                          </label>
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
                        className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 sm:py-1 text-[10px] font-medium rounded bg-violet-500/15 hover:bg-violet-500/25 disabled:opacity-50 disabled:cursor-not-allowed text-violet-800 dark:text-violet-100 border border-violet-600/35 dark:border-violet-500/40 cursor-pointer whitespace-nowrap"
                      >
                        {!isOnline ? (
                          <>
                            <WifiOff className="w-3 h-3 shrink-0" />
                            <span>Sin conexión</span>
                          </>
                        ) : (
                          <>
                            <Wand2 className="w-3 h-3 shrink-0" />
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
                        className="px-2 py-1 text-[10px] font-medium rounded bg-md-secondary-container hover:brightness-95 dark:hover:brightness-110 text-md-on-secondary-container border border-md-primary/40 cursor-pointer whitespace-nowrap"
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
                        className="p-1 rounded border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container disabled:opacity-40 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    </div>

                    {turnCalibAiNotice && (
                      <p className="text-[10px] text-md-on-surface leading-snug">
                        {turnCalibAiNotice}
                      </p>
                    )}
                    {!turnCalibAiNotice && turnCalib.rationale && (
                      <p className="text-[10px] text-md-on-surface-variant leading-snug">
                        {turnCalib.rationale}
                      </p>
                    )}
                  </div>
                )}

                {/* Pose-0 geometric invariant warnings */}
                {poseWarnings.length > 0 && (
                  <div className="p-2 rounded bg-amber-500/12 border border-amber-600/35 dark:border-amber-500/35 space-y-1">
                    <div className="flex items-center gap-1 text-[10px] font-medium text-amber-800 dark:text-amber-200">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>
                        Invariantes pose 0 ({activeHeadAxis === 'yaw' ? 'Yaw' : 'Pitch'}):{' '}
                        {poseWarnings.length} aviso(s)
                      </span>
                    </div>
                    <ul className="space-y-0.5 text-[10px] text-amber-800/90 dark:text-amber-100/90 max-h-24 overflow-y-auto studio-scroll">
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

