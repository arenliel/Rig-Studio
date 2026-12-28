import { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Plus,
  RotateCcw,
} from 'lucide-react';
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
}

interface CalibSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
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
  displayValue,
  onChange,
}: CalibSliderProps) {
  const clamped = Math.max(min, Math.min(max, value));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-md-on-surface-variant truncate">{label}</span>
        <span className="font-mono tabular-nums text-md-on-surface shrink-0">
          {displayValue !== undefined ? displayValue : value.toFixed(step >= 1 ? 0 : 1)}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="studio-slider"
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
    <div className="p-2.5 rounded-xl bg-md-surface-container border border-md-outline-variant space-y-2.5">
      {/* Header + Side Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-md-on-surface truncate">
              {variant === 'groups'
                ? 'Calibrar Poses y Pivotes de Brazo'
                : roleInfo.label}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-md-secondary-container text-[9px] font-mono text-md-on-secondary-container shrink-0 whitespace-nowrap">
              {HEAD_ANGLE_LABELS[ang]}
            </span>
          </div>
          <div className="text-[10px] text-md-on-surface-variant mt-0.5 flex flex-wrap items-center gap-x-1.5">
            <span>{roleInfo.label}</span>
            <span aria-hidden="true">·</span>
            <span>{pass === 'Behind' ? 'Detrás (Under)' : 'Delante (Over)'}</span>
            {!isPoseAvailableInView && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-300">
                  Pose dibujada en otra vista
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

      {/* Side switcher in unified Groups view */}
      {onSideChange && (
        <div className="grid grid-cols-2 gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
          {(
            [
              ['Right', 'Brazo Derecho'],
              ['Left', 'Brazo Izquierdo'],
            ] as const
          ).map(([sId, sLabel]) => (
            <button
              key={sId}
              type="button"
              onClick={() => onSideChange(sId)}
              className={`min-h-[36px] lg:min-h-[30px] px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                side === sId
                  ? 'bg-md-primary text-md-on-primary'
                  : 'text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              {sLabel}
            </button>
          ))}
        </div>
      )}

      {/* Direct All-Poses Selector for this Arm */}
      {allPoses.length === 0 && onChangeExpr && (
        <div className="px-2.5 py-2 rounded-lg border border-dashed border-md-outline-variant bg-md-surface-lowest text-[10px] text-md-on-surface-variant">
          {roleInfo.passFilter === 'Behind'
            ? 'Sin poses debajo del torso (Under) disponibles en esta vista.'
            : 'Sin poses disponibles para este brazo en esta vista.'}
        </div>
      )}
      {allPoses.length > 0 && onChangeExpr && (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[10px] text-md-on-surface-variant">
            <span>Pose a calibrar ({allPoses.length} disponibles)</span>
            <span className="font-mono tabular-nums">
              {poseIndex + 1}/{allPoses.length} ·{' '}
              {activeArmPoseInfo?.isSplit ? 'Con codo' : '1 pieza'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepPose(-1)}
              aria-label="Pose anterior"
              disabled={allPoses.length <= 1}
              className="min-h-[36px] min-w-[34px] flex items-center justify-center rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface disabled:opacity-40 cursor-pointer shrink-0"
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
              className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface focus:outline-none focus:border-md-primary"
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
              className="min-h-[36px] min-w-[34px] flex items-center justify-center rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface disabled:opacity-40 cursor-pointer shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Piece mode: segment toggle (Brazo superior Padre vs Antebrazo Hijo) */}
      {variant === 'piece' && activeArmPoseInfo?.isSplit && onArmEditTargetChange && (
        <div className="space-y-1">
          <span className="text-[10px] text-md-on-surface-variant block">
            Segmento a posicionar ({HEAD_ANGLE_LABELS[ang]})
          </span>
          <div className="grid grid-cols-2 gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
            <button
              type="button"
              onClick={() => onArmEditTargetChange('upper')}
              className={`min-h-[32px] py-1 px-2 text-[10px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                armEditTarget === 'upper'
                  ? 'bg-md-primary text-md-on-primary'
                  : 'text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              Brazo superior (Padre)
            </button>
            <button
              type="button"
              onClick={() => onArmEditTargetChange('forearm')}
              className={`min-h-[32px] py-1 px-2 text-[10px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                armEditTarget === 'forearm'
                  ? 'bg-cyan-600 text-white'
                  : 'text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              Antebrazo (Hijo)
            </button>
          </div>
        </div>
      )}

      {/* Split Pose Controls: Elbow Order, Pivot Picker, Forearm Offsets, Test Elbow Angle, Limits */}
      {activeArmPoseInfo?.isSplit ? (
        showForearmEditor ? (
          <div className="space-y-2.5 pt-1 border-t border-md-outline-variant">
            {/* Elbow Z-Order (All views for this pose) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="text-md-on-surface font-medium">
                  Orden en el codo (todas las vistas)
                </span>
                <span className="font-mono text-md-on-surface-variant">
                  Sugerido:{' '}
                  {linkRule.suggestedElbowOrder === 'upper_over_forearm'
                    ? 'Brazo sup.'
                    : 'Antebrazo'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                <button
                  type="button"
                  onClick={() => updatePoseLink({ elbowOrder: 'forearm_over_upper' })}
                  className={`min-h-[36px] lg:min-h-[30px] py-1 px-2 text-[10px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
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
                  className={`min-h-[36px] lg:min-h-[30px] py-1 px-2 text-[10px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                    linkRule.elbowOrder === 'upper_over_forearm'
                      ? 'bg-md-primary text-md-on-primary'
                      : 'text-md-on-surface-variant hover:text-md-on-surface'
                  }`}
                >
                  Brazo sup. encima
                </button>
              </div>
            </div>

            {/* Elbow Pivot Picker + Live Angle Test Slider together */}
            <div className="p-2.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-md-on-surface">
                  Pivote de giro del codo
                </span>
                <span className="text-[10px] font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                  {Math.round(effectiveElbow.x * 100)}%, {Math.round(effectiveElbow.y * 100)}%
                  {linkRule.elbowPivotNorm ? '' : ' (auto)'}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {onStartPickingElbowPivot && (
                  <button
                    type="button"
                    onClick={() => onStartPickingElbowPivot(side)}
                    className={`flex-1 min-h-[38px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      isPickingThisSide
                        ? 'bg-cyan-600 text-white border-cyan-500'
                        : 'bg-md-surface-container hover:bg-md-surface-high text-cyan-800 dark:text-cyan-200 border-cyan-600/40 dark:border-cyan-500/40'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {isPickingThisSide
                        ? 'Toca el codo en el lienzo… (Listo)'
                        : 'Colocar codo en el lienzo'}
                    </span>
                  </button>
                )}
                {linkRule.elbowPivotNorm && (
                  <button
                    type="button"
                    onClick={() => updateViewFineTransform({ elbowPivotNorm: undefined })}
                    title="Volver al pivote de codo automático"
                    className="min-h-[38px] px-2.5 py-1.5 text-[10px] rounded-lg border border-md-outline-variant bg-md-surface-container hover:bg-md-surface-high text-md-on-surface cursor-pointer shrink-0"
                  >
                    Auto
                  </button>
                )}
              </div>

              {hasSplit && onChangeExpr && (
                <div className="pt-1 border-t border-md-outline-variant/70 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-md-on-surface">
                      Probar flexión del codo <span className="text-md-on-surface-variant">(vista previa)</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono tabular-nums text-md-primary">{forearmRot}°</span>
                      {Math.abs(forearmRot) > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeExpr(isRightArm ? { forearmRotR: 0 } : { forearmRotL: 0 })
                          }
                          className="text-[10px] text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                        >
                          0°
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={forearmRotMin}
                    max={forearmRotMax}
                    step={1}
                    value={clampedForearmRot}
                    onChange={(e) => {
                      const splitId =
                        (capabilities &&
                          resolveSplitArmPoseId(capabilities, side, poseId, pass)) ||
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
                </div>
              )}
            </div>

            {/* Forearm Child Alignment in Current View */}
            <div className="p-2.5 rounded-lg bg-md-surface-lowest border border-cyan-600/30 dark:border-cyan-500/25 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-cyan-800 dark:text-cyan-200 truncate">
                  Alineación Antebrazo ({HEAD_ANGLE_LABELS[ang]})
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
                  className="inline-flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restaurar
                </button>
              </div>

              <CalibSlider
                label="Desplazamiento ΔX"
                value={linkRule.offsetX}
                min={-200}
                max={200}
                step={1}
                unit="px"
                onChange={(offsetX) => updateViewFineTransform({ offsetX })}
              />
              <CalibSlider
                label="Desplazamiento ΔY"
                value={linkRule.offsetY}
                min={-200}
                max={200}
                step={1}
                unit="px"
                onChange={(offsetY) => updateViewFineTransform({ offsetY })}
              />
              <CalibSlider
                label="Rotación base antebrazo"
                value={linkRule.rotDeg}
                min={-180}
                max={180}
                step={1}
                unit="°"
                onChange={(rotDeg) => updateViewFineTransform({ rotDeg })}
              />
              <CalibSlider
                label="Escala Horizontal (W)"
                value={linkRule.scaleX}
                min={0.5}
                max={1.5}
                step={0.01}
                unit="%"
                displayValue={(linkRule.scaleX * 100).toFixed(0)}
                onChange={(scaleX) => updateViewFineTransform({ scaleX })}
              />
              <CalibSlider
                label="Escala Vertical (H)"
                value={linkRule.scaleY}
                min={0.5}
                max={1.5}
                step={0.01}
                unit="%"
                displayValue={(linkRule.scaleY * 100).toFixed(0)}
                onChange={(scaleY) => updateViewFineTransform({ scaleY })}
              />
            </div>

            {/* Elbow Rotation Limits (All views) */}
            <div className="pt-1 border-t border-md-outline-variant/80">
              <button
                type="button"
                onClick={() => setLimitsOpen((v) => !v)}
                className="w-full flex items-center justify-between text-[11px] text-md-on-surface-variant hover:text-md-on-surface py-1 cursor-pointer"
              >
                <span>Límites de giro del codo (todas las vistas)</span>
                {limitsOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>

              {limitsOpen && (
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-md-on-surface-variant block">Codo Mín (°)</span>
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
                      className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface"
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
                      className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2 pt-1 border-t border-md-outline-variant">
            <p className="text-[10px] text-md-on-surface-variant leading-relaxed">
              Calibrando el <strong className="text-md-on-surface">brazo superior</strong> (pivote de hombro, giro del cuerpo y anclaje al torso).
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
                    side,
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
        )
      ) : (
        <p className="text-[10px] text-md-on-surface-variant leading-relaxed pt-1 border-t border-md-outline-variant">
          Esta pose es de 1 pieza unificada (sin articulación de codo). Su profundidad respecto al
          torso viene de su carpeta PSD ({pass === 'Behind' ? 'Detrás' : 'Delante'}).
        </p>
      )}

      {/* Optional Hand preview selector + Combine Forearm shortcut in unified Groups panel */}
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
          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-dashed border-md-primary/50 bg-md-surface-lowest hover:bg-md-secondary-container text-md-on-secondary-container transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>Combinar con otro Antebrazo (PSD o PNG)</span>
        </button>
      )}

      {hands.length > 0 && onChangeExpr && (!activeArmPoseInfo?.isSplit || showForearmEditor) && (
        <label className="block space-y-1 pt-1 border-t border-md-outline-variant/80">
          <span className="text-[10px] text-md-on-surface-variant block">
            Mano {isRightArm ? 'Derecha' : 'Izquierda'} (vista previa)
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
            className="w-full min-h-[34px] px-2 py-1 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface"
          >
            {capabilities && !isSplitArmPose(capabilities, side, poseId) && (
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
    </div>
  );
}
