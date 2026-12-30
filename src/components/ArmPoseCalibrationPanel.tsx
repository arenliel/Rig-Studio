import { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { M3SegmentedBar, M3SliderTrack } from './M3Controls';
import {
  computeSmartDefaultElbowPivotNorm,
  extractForearmRuleKey,
  filterArmPosesForView,
  formatArmPoseLabelClean,
  getArmPerspectiveRole,
  getArmPoseRuleKey,
  hasOwnBehindArmAsset,
  inferArmBasePass,
  isSplitArmPose,
  resolveArmEffectiveRule,
  resolveForearmLinkRule,
  resolveSplitArmPoseId,
} from '../rig/armResolver';
import { HEAD_ANGLE_LABELS } from '../rig/defaultProfiles';
import { headAngleToInternalPrefix } from '../rig/rigLoader';
import type {
  ArmForearmLinkRule,
  ArmPoseCode,
  ArmRigConfig,
  DiscoveredArmPose,
  ExpressionState,
  HeadAngle,
  RigAssetBundle,
  RigCapabilities,
  RigDefinition,
} from '../types/rig';

interface ArmPoseCalibrationPanelProps {
  ang: HeadAngle;
  side: 'Right' | 'Left';
  onSideChange?: (side: 'Right' | 'Left') => void;
  capabilities?: RigCapabilities;
  rigDefinition?: RigDefinition;
  bundle?: RigAssetBundle;
  expr?: ExpressionState;
  onChangeExpr?: (patch: Partial<ExpressionState>) => void;
  onUpdateArmConfig: (armRigConfig: ArmRigConfig) => void;
  /** 'groups' = all-poses unified selector + elbow/pivots; 'piece' = includes upper/forearm segment switch for layer transforms */
  variant?: 'groups' | 'piece';
  armEditTarget?: 'upper' | 'forearm';
  onArmEditTargetChange?: (target: 'upper' | 'forearm') => void;
  pickingElbowPivot?: boolean;
  pickingElbowSide?: 'Right' | 'Left' | null;
  onStartPickingElbowPivot?: (side: 'Right' | 'Left') => void;
  onOpenAddArmCombo?: (ctx: {
    side: 'Right' | 'Left';
    pass: 'Front' | 'Behind';
    upperArmPath: string;
    upperAngleLabel: string;
  }) => void;
  onDeleteCustomArmCombination?: (comboId: string, side: 'Right' | 'Left') => void;
}

interface CalibSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  neutralValue?: number;
  defaultValue?: number;
  displayValue?: string;
  onChange: (nextVal: number) => void;
}

function CalibSlider({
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
}: CalibSliderProps) {
  const clamped = Math.max(min, Math.min(max, value));
  const inferredNeutral =
    neutralValue !== undefined
      ? neutralValue
      : unit === '%' && min < 1 && max > 1
        ? 1
        : min < 0 && max > 0
          ? 0
          : min;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-md-on-surface-variant truncate">{label}</span>
        <span className="font-mono tabular-nums text-md-primary shrink-0">
          {displayValue !== undefined ? displayValue : value.toFixed(step >= 1 ? 0 : 1)} {unit}
        </span>
      </div>
      <M3SliderTrack
        min={min}
        max={max}
        step={step}
        value={clamped}
        neutralValue={inferredNeutral}
        defaultValue={defaultValue ?? inferredNeutral}
        ariaLabel={label}
        onChange={onChange}
      />
    </div>
  );
}

export function ArmPoseCalibrationPanel({
  ang,
  side,
  onSideChange,
  capabilities,
  rigDefinition,
  bundle,
  expr,
  onChangeExpr,
  onUpdateArmConfig,
  variant = 'piece',
  armEditTarget = 'upper',
  onArmEditTargetChange,
  pickingElbowPivot = false,
  pickingElbowSide = null,
  onStartPickingElbowPivot,
  onOpenAddArmCombo,
  onDeleteCustomArmCombination,
}: ArmPoseCalibrationPanelProps) {
  const [limitsOpen, setLimitsOpen] = useState(false);

  const isRightArm = side === 'Right';
  const allPoses: DiscoveredArmPose[] = filterArmPosesForView(capabilities, side, ang);

  const activeArmCode = expr ? (isRightArm ? expr.armR : expr.armL) : allPoses[0]?.id || '';
  const activeArmPoseInfo =
    allPoses.find((p) => p.id === activeArmCode) ||
    allPoses.find((p) => p.isSplit) ||
    allPoses[0];
  const poseId = activeArmPoseInfo?.id || activeArmCode || '';
  const poseIndex = Math.max(
    0,
    allPoses.findIndex((p) => p.id === poseId)
  );

  const roleInfo = getArmPerspectiveRole(ang, side);
  const pass = inferArmBasePass(poseId, activeArmPoseInfo?.pass);
  const legacyForearmKey = extractForearmRuleKey(activeArmPoseInfo?.forearmPath, poseId);
  const poseRuleKey = getArmPoseRuleKey(side, poseId);

  const linkRule = resolveForearmLinkRule(
    rigDefinition,
    ang,
    legacyForearmKey || poseId,
    activeArmPoseInfo?.upperArmPath,
    {
      side,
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
    } else {
      const merged: ArmForearmLinkRule = {
        ...(viewMap[poseRuleKey] || {}),
        ...patch,
      };
      for (const key of Object.keys(merged) as Array<keyof ArmForearmLinkRule>) {
        if (merged[key] === undefined) {
          delete merged[key];
        }
      }
      if (Object.keys(merged).length === 0) {
        delete viewMap[poseRuleKey];
      } else {
        viewMap[poseRuleKey] = merged;
      }
    }
    if (Object.keys(viewMap).length === 0) {
      delete nextTransformsByView[ang];
    } else {
      nextTransformsByView[ang] = viewMap;
    }
    onUpdateArmConfig({
      ...cfg,
      forearmTransformsByView: nextTransformsByView,
    });
  };

  const selectPose = (nextPose: DiscoveredArmPose) => {
    if (!onChangeExpr) return;
    onChangeExpr(
      isRightArm ? { armR: nextPose.id as ArmPoseCode } : { armL: nextPose.id as ArmPoseCode }
    );
  };

  const stepPose = (dir: -1 | 1) => {
    if (allPoses.length === 0) return;
    const nextIdx = (poseIndex + dir + allPoses.length) % allPoses.length;
    selectPose(allPoses[nextIdx]);
  };

  const hasSplit = isRightArm
    ? capabilities?.hasSplitArmsRight
    : capabilities?.hasSplitArmsLeft;
  const hands = (isRightArm ? capabilities?.handsRight : capabilities?.handsLeft) || [];
  const handValue = expr ? (isRightArm ? expr.handR : expr.handL) : undefined;
  const forearmRot = expr ? (isRightArm ? expr.forearmRotR ?? 0 : expr.forearmRotL ?? 0) : 0;
  const isPickingThisSide = Boolean(
    pickingElbowPivot && (!pickingElbowSide || pickingElbowSide === side)
  );
  const armEffectiveRule = resolveArmEffectiveRule(
    rigDefinition,
    ang,
    poseId,
    activeArmPoseInfo?.forearmPath,
    pass,
    ang === 'back34' || ang === 'back0',
    bundle ? hasOwnBehindArmAsset(bundle, ang, pass, activeArmPoseInfo?.layerPaths) : false,
    activeArmPoseInfo?.upperArmPath,
    side,
    activeArmPoseInfo?.label
  );
  const forearmRotMin = armEffectiveRule.forearmRotMinDeg ?? -90;
  const forearmRotMax = armEffectiveRule.forearmRotMaxDeg ?? 90;
  const clampedForearmRot = Math.max(forearmRotMin, Math.min(forearmRotMax, forearmRot));

  const showForearmEditor =
    variant === 'groups'
      ? Boolean(activeArmPoseInfo?.isSplit)
      : Boolean(activeArmPoseInfo?.isSplit && armEditTarget === 'forearm');

  const viewPfx = headAngleToInternalPrefix(ang);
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

  const isPoseAvailableInView =
    !activeArmPoseInfo?.availableViews || activeArmPoseInfo.availableViews.includes(ang);

  return (
    <div className="p-3 rounded-2xl bg-md-surface-low md-elevation-1 space-y-2.5">
      {/* Header + Side Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-md-on-surface truncate">
            {variant === 'groups' ? 'Poses y codo de brazo' : roleInfo.label}
          </div>
          <div className="text-[11px] text-md-on-surface-variant mt-0.5 flex flex-wrap items-center gap-x-1.5">
            <span>{pass === 'Behind' ? 'Detrás del torso' : 'Delante del torso'}</span>
            {!isPoseAvailableInView && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-300">
                  Pose compartida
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
            className="text-[11px] font-medium text-md-primary hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            {linkRule.hasViewOverride ? 'Restaurar vista' : 'Restaurar pose'}
          </button>
        )}
      </div>

      {/* Side switcher in unified Groups view */}
      {onSideChange && (
        <M3SegmentedBar<'Right' | 'Left'>
          size="sm"
          value={side}
          onChange={onSideChange}
          options={[
            { id: 'Right', label: 'Brazo Derecho', activeTone: 'primary' },
            { id: 'Left', label: 'Brazo Izquierdo', activeTone: 'primary' },
          ]}
        />
      )}

      {/* Direct All-Poses Selector for this Arm */}
      {allPoses.length === 0 && onChangeExpr && (
        <div className="px-3 py-2 rounded-xl border border-dashed border-md-outline-variant bg-md-surface-lowest text-[11px] text-md-on-surface-variant">
          {roleInfo.passFilter === 'Behind'
            ? 'Sin poses debajo del torso disponibles en esta vista.'
            : 'Sin poses disponibles para este brazo en esta vista.'}
        </div>
      )}
      {allPoses.length > 0 && onChangeExpr && (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-md-on-surface-variant">
            <span>Pose</span>
            <span className="font-mono tabular-nums">
              {poseIndex + 1}/{allPoses.length} ·{' '}
              {activeArmPoseInfo?.isSplit ? 'Con codo' : '1 pieza'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepPose(-1)}
              aria-label="Pose anterior"
              disabled={allPoses.length <= 1}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface disabled:opacity-40 cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              aria-label={`Pose del brazo ${isRightArm ? 'derecho' : 'izquierdo'}`}
              value={poseId}
              onChange={(e) => {
                const chosen = allPoses.find((p) => p.id === e.target.value);
                if (chosen) selectPose(chosen);
              }}
              className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1 text-xs rounded-xl border border-md-outline-variant bg-md-surface-lowest text-md-on-surface focus:outline-none focus:border-md-primary"
            >
              {allPoses.map((p) => {
                const passTag = p.pass === 'Behind' ? 'Detrás' : 'Delante';
                const splitTag = p.isSplit ? 'Codo' : '1p';
                return (
                  <option key={p.id} value={p.id}>
                    {formatArmPoseLabelClean(p)} ({passTag} · {splitTag})
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              onClick={() => stepPose(1)}
              aria-label="Pose siguiente"
              disabled={allPoses.length <= 1}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-on-surface disabled:opacity-40 cursor-pointer shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {poseId.startsWith('custom_arm:') && onDeleteCustomArmCombination && (
              <button
                type="button"
                onClick={() => onDeleteCustomArmCombination(poseId, side)}
                title="Eliminar combinación personalizada"
                aria-label="Eliminar combinación personalizada"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-md-surface-container hover:bg-md-error-container text-md-on-surface-variant hover:text-md-on-error-container transition-colors cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Piece mode: segment toggle */}
      {variant === 'piece' && activeArmPoseInfo?.isSplit && onArmEditTargetChange && (
        <div className="space-y-1">
          <span className="text-[11px] text-md-on-surface-variant block">
            Segmento activo
          </span>
          <M3SegmentedBar<'upper' | 'forearm'>
            size="sm"
            value={armEditTarget}
            onChange={onArmEditTargetChange}
            options={[
              { id: 'upper', label: 'Brazo superior', activeTone: 'primary' },
              { id: 'forearm', label: 'Antebrazo', activeTone: 'tertiary' },
            ]}
          />
        </div>
      )}

      {/* Split Pose Controls: Elbow Order, Pivot Picker, Forearm Offsets, Test Elbow Angle, Limits */}
      {activeArmPoseInfo?.isSplit ? (
        showForearmEditor ? (
          <div className="space-y-2.5 pt-2 border-t border-md-outline-variant/60">
            {/* Elbow Z-Order */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-md-on-surface font-medium">
                  Orden en el codo
                </span>
                <span className="text-md-on-surface-variant">
                  Sugerido:{' '}
                  {linkRule.suggestedElbowOrder === 'upper_over_forearm'
                    ? 'Brazo sup.'
                    : 'Antebrazo'}
                </span>
              </div>
              <M3SegmentedBar<'forearm_over_upper' | 'upper_over_forearm'>
                size="sm"
                value={linkRule.elbowOrder}
                onChange={(elbowOrder) => updatePoseLink({ elbowOrder })}
                options={[
                  { id: 'forearm_over_upper', label: 'Antebrazo encima', activeTone: 'primary' },
                  { id: 'upper_over_forearm', label: 'Brazo sup. encima', activeTone: 'primary' },
                ]}
              />
            </div>

            {/* Elbow Pivot Picker + Live Angle Test Slider */}
            <div className="p-2.5 rounded-xl bg-md-surface-container space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-md-on-surface">
                  Pivote del codo
                </span>
                <span className="text-[11px] font-mono tabular-nums text-md-primary">
                  {Math.round(effectiveElbow.x * 100)}%, {Math.round(effectiveElbow.y * 100)}%
                  {linkRule.elbowPivotNorm ? '' : ' (auto)'}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {onStartPickingElbowPivot && (
                  <button
                    type="button"
                    onClick={() => onStartPickingElbowPivot(side)}
                    className={`flex-1 min-h-[36px] flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                      isPickingThisSide
                        ? 'bg-md-primary text-md-on-primary md-elevation-1'
                        : 'bg-md-secondary-container text-md-on-secondary-container md-state-layer'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {isPickingThisSide ? 'Toca el codo en lienzo…' : 'Colocar codo en lienzo'}
                    </span>
                  </button>
                )}
                {linkRule.elbowPivotNorm && (
                  <button
                    type="button"
                    onClick={() => updateViewFineTransform({ elbowPivotNorm: undefined })}
                    title="Volver al pivote de codo automático"
                    className="min-h-[36px] px-3 py-1.5 text-[11px] font-medium rounded-full bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface cursor-pointer shrink-0"
                  >
                    Auto
                  </button>
                )}
              </div>

              {hasSplit && onChangeExpr && (
                <div className="pt-1.5 border-t border-md-outline-variant/60 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-md-on-surface">Flexión de prueba</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono tabular-nums text-md-primary">{forearmRot}°</span>
                      {Math.abs(forearmRot) > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeExpr(isRightArm ? { forearmRotR: 0 } : { forearmRotL: 0 })
                          }
                          className="px-1.5 py-0.5 rounded-full text-[11px] text-md-primary hover:bg-md-primary/10 cursor-pointer"
                        >
                          0°
                        </button>
                      )}
                    </div>
                  </div>
                  <M3SliderTrack
                    min={forearmRotMin}
                    max={forearmRotMax}
                    step={1}
                    value={clampedForearmRot}
                    neutralValue={0}
                    ariaLabel="Flexión de prueba del codo"
                    onChange={(val) => {
                      const splitId =
                        (capabilities &&
                          resolveSplitArmPoseId(capabilities, side, poseId, pass)) ||
                        poseId;
                      onChangeExpr(
                        isRightArm
                          ? { armR: splitId as ArmPoseCode, forearmRotR: val }
                          : { armL: splitId as ArmPoseCode, forearmRotL: val }
                      );
                    }}
                  />
                </div>
              )}
            </div>

            {/* Forearm Child Alignment in Current View */}
            <div className="p-2.5 rounded-xl bg-md-surface-container space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-md-on-surface truncate">
                  Alineación antebrazo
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
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-md-primary hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restaurar
                </button>
              </div>

              <CalibSlider
                label="Posición X"
                value={linkRule.offsetX}
                min={-200}
                max={200}
                step={1}
                unit="px"
                onChange={(offsetX) => updateViewFineTransform({ offsetX })}
              />
              <CalibSlider
                label="Posición Y"
                value={linkRule.offsetY}
                min={-200}
                max={200}
                step={1}
                unit="px"
                onChange={(offsetY) => updateViewFineTransform({ offsetY })}
              />
              <CalibSlider
                label="Rotación"
                value={linkRule.rotDeg}
                min={-180}
                max={180}
                step={1}
                unit="°"
                onChange={(rotDeg) => updateViewFineTransform({ rotDeg })}
              />
              <CalibSlider
                label="Ancho"
                value={linkRule.scaleX}
                min={0.5}
                max={1.5}
                step={0.01}
                unit="%"
                neutralValue={1}
                displayValue={(linkRule.scaleX * 100).toFixed(0)}
                onChange={(scaleX) => updateViewFineTransform({ scaleX })}
              />
              <CalibSlider
                label="Alto"
                value={linkRule.scaleY}
                min={0.5}
                max={1.5}
                step={0.01}
                unit="%"
                neutralValue={1}
                displayValue={(linkRule.scaleY * 100).toFixed(0)}
                onChange={(scaleY) => updateViewFineTransform({ scaleY })}
              />
            </div>

            {/* Elbow Rotation Limits */}
            <div className="pt-1 border-t border-md-outline-variant/60">
              <button
                type="button"
                onClick={() => setLimitsOpen((v) => !v)}
                className="w-full flex items-center justify-between text-[11px] text-md-on-surface-variant hover:text-md-on-surface py-1 cursor-pointer"
              >
                <span>Límites de giro del codo</span>
                {limitsOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>

              {limitsOpen && (
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant block">Mín (°)</span>
                    <input
                      type="number"
                      min={-160}
                      max={0}
                      step={5}
                      value={linkRule.forearmRotMinDeg ?? -90}
                      onChange={(e) => {
                        const raw = e.target.value === '' ? -90 : Number(e.target.value);
                        if (!Number.isFinite(raw)) return;
                        const currentMax = linkRule.forearmRotMaxDeg ?? 90;
                        const nextMin = Math.min(Math.max(-160, Math.min(0, raw)), currentMax);
                        updatePoseLink({ forearmRotMinDeg: nextMin });
                        if (onChangeExpr && forearmRot < nextMin) {
                          onChangeExpr(isRightArm ? { forearmRotR: nextMin } : { forearmRotL: nextMin });
                        }
                      }}
                      className="w-full px-2.5 py-1 text-xs font-mono tabular-nums bg-md-surface-lowest border border-md-outline-variant rounded-xl text-md-on-surface"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-md-on-surface-variant block">Máx (°)</span>
                    <input
                      type="number"
                      min={0}
                      max={160}
                      step={5}
                      value={linkRule.forearmRotMaxDeg ?? 90}
                      onChange={(e) => {
                        const raw = e.target.value === '' ? 90 : Number(e.target.value);
                        if (!Number.isFinite(raw)) return;
                        const currentMin = linkRule.forearmRotMinDeg ?? -90;
                        const nextMax = Math.max(Math.max(0, Math.min(160, raw)), currentMin);
                        updatePoseLink({ forearmRotMaxDeg: nextMax });
                        if (onChangeExpr && forearmRot > nextMax) {
                          onChangeExpr(isRightArm ? { forearmRotR: nextMax } : { forearmRotL: nextMax });
                        }
                      }}
                      className="w-full px-2.5 py-1 text-xs font-mono tabular-nums bg-md-surface-lowest border border-md-outline-variant rounded-xl text-md-on-surface"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2 pt-2 border-t border-md-outline-variant/60">
            <p className="text-[11px] text-md-on-surface-variant leading-relaxed">
              Calibrando el <strong className="text-md-on-surface">brazo superior</strong>.
              Para ajustar el codo, cambia a <strong className="text-md-primary">Antebrazo</strong>.
            </p>
            {onOpenAddArmCombo && linkRule.upperArmPath && linkRule.upperArmPath !== 'none' && (
              <button
                type="button"
                onClick={() => {
                  const upperPath = linkRule.upperArmPath;
                  if (!upperPath || upperPath === 'none') return;
                  const upperName = upperPath.split('/').pop() || 'Brazo';
                  onOpenAddArmCombo({
                    side,
                    pass,
                    upperArmPath: upperPath,
                    upperAngleLabel: `${upperName} (${pass === 'Behind' ? 'Under' : 'Over'})`,
                  });
                }}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full bg-md-secondary-container text-md-on-secondary-container md-state-layer transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Combinar con otro Antebrazo</span>
              </button>
            )}
          </div>
        )
      ) : (
        <p className="text-[11px] text-md-on-surface-variant leading-relaxed pt-2 border-t border-md-outline-variant/60">
          Pose unificada de 1 pieza ({pass === 'Behind' ? 'detrás' : 'delante'} del torso).
        </p>
      )}

      {/* Combine Forearm shortcut in unified Groups panel */}
      {variant === 'groups' && onOpenAddArmCombo && linkRule.upperArmPath && linkRule.upperArmPath !== 'none' && activeArmPoseInfo?.isSplit && (
        <button
          type="button"
          onClick={() => {
            const upperPath = linkRule.upperArmPath;
            if (!upperPath || upperPath === 'none') return;
            const upperName = upperPath.split('/').pop() || 'Brazo';
            onOpenAddArmCombo({
              side,
              pass,
              upperArmPath: upperPath,
              upperAngleLabel: `${upperName} (${pass === 'Behind' ? 'Under' : 'Over'})`,
            });
          }}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full bg-md-surface-container hover:bg-md-surface-high text-md-primary transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>Combinar con otro Antebrazo</span>
        </button>
      )}

      {hands.length > 0 && onChangeExpr && (!activeArmPoseInfo?.isSplit || showForearmEditor) && (
        <label className="block space-y-1 pt-2 border-t border-md-outline-variant/60">
          <span className="text-[11px] text-md-on-surface-variant block">
            Mano ({isRightArm ? 'Derecha' : 'Izquierda'})
          </span>
          <select
            value={
              capabilities && isSplitArmPose(capabilities, side, poseId)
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
            className="w-full min-h-[34px] px-2.5 py-1 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-xl text-md-on-surface"
          >
            {capabilities && !isSplitArmPose(capabilities, side, poseId) && (
              <option value="">Integrada en el brazo</option>
            )}
            {hands.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
