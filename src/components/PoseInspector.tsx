import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Copy, RotateCcw, Sparkles } from 'lucide-react';
import {
  extractForearmRuleKey,
  filterArmPosesForView,
  formatArmPoseLabelClean,
  getArmPerspectiveRole,
  getArmPoseRuleKey,
  getAvailableAnglesFromCapabilities,
  resolveForearmLinkRule,
} from '../rig/armResolver';
import { getBridgePosePairKey } from '../rig/limitedAnimation';
import {
  BODY_SLOT_META,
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
import type {
  ArmForearmLinkRule,
  ArmRigConfig,
  BodySlotId,
  BridgePoseConfig,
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
  RigPoseProfile,
  RigSlotId,
  SlotParentRule,
} from '../types/rig';
import { Pivot9Selector } from './Pivot9Selector';

interface PoseInspectorProps {
  ang: HeadAngle;
  axis: PoseAxis;
  extreme: KeyExtreme;
  selectedSlot: RigSlotId;
  selectedSlots?: RigSlotId[];
  profile: RigPoseProfile;
  capabilities?: RigCapabilities;
  rigDefinition?: RigDefinition;
  bundle?: RigAssetBundle;
  expr?: ExpressionState;
  activeNodeKey?: string;
  includeHairArcRotation?: boolean;
  autoRigNotice?: string | null;
  onAxisChange: (axis: PoseAxis) => void;
  onExtremeChange: (extreme: KeyExtreme) => void;
  onSelectSlot: (slot: RigSlotId) => void;
  onToggleHairArcRotation?: (enabled: boolean) => void;
  onClearMultiSelect?: () => void;
  onApplyRelativeMultiDelta?: (delta: {
    dx?: number;
    dy?: number;
    scaleDelta?: number;
    rotDelta?: number;
  }) => void;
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
  onChangeArmPose?: (side: 'Right' | 'Left', poseId: string) => void;
  armEditTarget?: 'upper' | 'forearm';
  onArmEditTargetChange?: (target: 'upper' | 'forearm') => void;
  onUpdateHierarchyMode?: (mode: HierarchyCompensationMode) => void;
  onUpdateBridgePose?: (pairKey: string, config: BridgePoseConfig | null) => void;
  onMirrorToOpposite: (axis: PoseAxis, fromExtreme: KeyExtreme, slot: RigSlotId) => void;
  onSuggestLayer: (axis: PoseAxis, extreme: KeyExtreme, slot: RigSlotId) => void;
  onSuggestFullPose: (axis: PoseAxis, extreme: KeyExtreme) => void;
  onResetSlot: (axis: PoseAxis, extreme: KeyExtreme, slot: RigSlotId) => void;
  onResetProfileToDefault: () => void;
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
}: SliderRowProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-slate-300 truncate">{label}</span>
        <div className="flex items-center gap-1 shrink-0">
          <input
            type="number"
            value={displayValue !== undefined ? Number(displayValue) : Number(value.toFixed(2))}
            step={unit === '%' ? 0.5 : step}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (!Number.isFinite(parsed)) return;
              onChange(unit === '%' ? parsed / 100 : parsed);
            }}
            className="w-16 px-1.5 py-0.5 text-right font-mono tabular-nums text-xs bg-[#0F172A] border border-slate-700/70 rounded text-slate-100 focus:outline-none focus:border-blue-500"
          />
          <span className="text-[11px] text-slate-500 font-mono w-5">{unit}</span>
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="studio-slider"
      />
    </div>
  );
}

export function PoseInspector({
  ang,
  axis,
  extreme,
  selectedSlot,
  selectedSlots,
  profile,
  capabilities,
  rigDefinition,
  bundle,
  expr,
  activeNodeKey,
  includeHairArcRotation = false,
  autoRigNotice,
  onAxisChange,
  onExtremeChange,
  onSelectSlot,
  onToggleHairArcRotation,
  onClearMultiSelect,
  onApplyRelativeMultiDelta,
  onToggleEditedManually,
  onUpdateTransform,
  onUpdateParentRule,
  onUpdateArmConfig,
  onChangeArmPose,
  armEditTarget,
  onArmEditTargetChange,
  onUpdateHierarchyMode,
  onUpdateBridgePose,
  onMirrorToOpposite,
  onSuggestLayer,
  onSuggestFullPose,
  onResetSlot,
  onResetProfileToDefault,
}: PoseInspectorProps) {
  const isBodyAxis = axis === 'body';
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
  const customDef = customSlots.find((c) => c.id === effectiveSlot);

  const fallbackTransform: LayerKeyTransform = {
    ...NEUTRAL_TRANSFORM,
    pivot9: customDef?.defaultPivot9 || 'middle-center',
  };

  let currentTransform: LayerKeyTransform;
  if (isCustomSlot) {
    if (isBodyAxis) {
      const bodyKeys = getBodyPoseKeys(profile, ang);
      currentTransform = bodyKeys.custom?.[extreme]?.[effectiveSlot] || fallbackTransform;
    } else {
      const axisKeys = getHeadAxisKeys(profile, ang, axis);
      currentTransform = axisKeys.custom?.[extreme]?.[effectiveSlot] || fallbackTransform;
    }
  } else if (isBodyAxis) {
    const bodyKeys = getBodyPoseKeys(profile, ang);
    currentTransform =
      (extreme === 'zero'
        ? bodyKeys.zero?.[effectiveSlot as BodySlotId]
        : bodyKeys[extreme]?.[effectiveSlot as BodySlotId]) || NEUTRAL_TRANSFORM;
  } else {
    const axisKeys = getHeadAxisKeys(profile, ang, axis);
    currentTransform =
      (extreme === 'zero'
        ? axisKeys.zero?.[effectiveSlot as HeadSlotId]
        : axisKeys[extreme]?.[effectiveSlot as HeadSlotId]) || NEUTRAL_TRANSFORM;
  }

  const meta = getSlotMeta(effectiveSlot, customSlots, ang);
  const hasViewOverrideForSlot = hasViewParentOverride(rigDefinition, ang, effectiveSlot);
  const [hierarchyScope, setHierarchyScope] = useState<'global' | 'view'>(
    hasViewOverrideForSlot ? 'view' : 'global'
  );
  const [armAdvancedOpen, setArmAdvancedOpen] = useState(false);
  const [localArmEditTarget, setLocalArmEditTarget] = useState<'upper' | 'forearm'>('upper');
  const activeArmEditTarget = armEditTarget ?? localArmEditTarget;
  const setActiveArmEditTarget = (t: 'upper' | 'forearm') => {
    if (onArmEditTargetChange) onArmEditTargetChange(t);
    else setLocalArmEditTarget(t);
  };

  useEffect(() => {
    setHierarchyScope(hasViewOverrideForSlot ? 'view' : 'global');
  }, [effectiveSlot, ang, hasViewOverrideForSlot]);

  const isArmSlot = effectiveSlot === 'armRight' || effectiveSlot === 'armLeft';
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

  const update = (patch: Partial<LayerKeyTransform>) => {
    onUpdateTransform(axis, extreme, effectiveSlot, patch);
  };

  const isBackView = ang === 'back34' || ang === 'back0';
  const rawQuickButtons: Array<{ slot: HeadSlotId; label: string }> = isBackView
    ? [
        { slot: 'backHair', label: 'Pelo Trasero' },
        { slot: 'frontHair', label: 'Pelo Frontal' },
        { slot: 'headBase', label: 'Cráneo' },
      ]
    : ang === 'profile'
      ? [
          { slot: 'nearEye', label: 'Ojo Perfil' },
          { slot: 'backHair', label: 'Pelo Trasero' },
          { slot: 'frontHair', label: 'Pelo Frontal' },
        ]
      : ang === 'fr'
        ? [
            { slot: 'farEye', label: 'Ojo Der' },
            { slot: 'nearEye', label: 'Ojo Izq' },
            { slot: 'frontHair', label: 'Pelo Frontal' },
          ]
        : [
            { slot: 'farEye', label: 'Ojo Lejano' },
            { slot: 'backHair', label: 'Pelo Trasero' },
            { slot: 'frontHair', label: 'Pelo Frontal' },
          ];

  const quickButtons = rawQuickButtons.filter(
    (b) => !capabilities || capabilities.availableHeadSlots.includes(b.slot)
  );

  return (
    <div className="space-y-4">
      {/* Axis & Key Extreme Selectors */}
      <div className="space-y-2.5 pb-3 border-b border-slate-800/80">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">
            Eje de Pose ({HEAD_ANGLE_LABELS[ang]})
          </span>
          <button
            type="button"
            onClick={onResetProfileToDefault}
            className="text-[11px] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Restaurar perfil base
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-md">
          {(
            [
              ['yaw', 'Giro Yaw'],
              ['pitch', 'Asentir Pitch'],
              ['body', 'Cuerpo'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => onAxisChange(id)}
              className={`px-2 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                axis === id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-md">
          <button
            type="button"
            onClick={() => onExtremeChange('minus1')}
            className={`px-2 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
              extreme === 'minus1'
                ? 'bg-amber-600/90 text-white'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            Pose −1
          </button>
          <button
            type="button"
            onClick={() => onExtremeChange('zero')}
            className={`px-2 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
              extreme === 'zero'
                ? 'bg-emerald-600/90 text-white'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            Pose 0
          </button>
          <button
            type="button"
            onClick={() => onExtremeChange('plus1')}
            className={`px-2 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap font-mono tabular-nums ${
              extreme === 'plus1'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            Pose +1
          </button>
        </div>

        {!isBodyAxis && quickButtons.length > 0 && (
          <div className="flex items-center justify-between pt-1 gap-2">
            <span className="text-[11px] text-slate-400 shrink-0">Acceso rápido:</span>
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              {quickButtons.map((b) => (
                <button
                  key={b.slot}
                  type="button"
                  onClick={() => onSelectSlot(b.slot)}
                  className={`px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    effectiveSlot === b.slot
                      ? 'border-blue-500/70 bg-blue-500/15 text-blue-300'
                      : 'border-slate-700/70 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Selected Slot Header & Cropped Photoshop-style Layer Preview */}
      <div className="space-y-2.5 pb-3 border-b border-slate-800/80">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-slate-100 leading-tight">{meta.label}</h3>
              {isCustomSlot && (
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30">
                  Custom
                </span>
              )}
              {currentTransform.editedManually && (
                <button
                  type="button"
                  onClick={() => onToggleEditedManually?.(axis, extreme, effectiveSlot, false)}
                  title="Editada manualmente: Auto-rig la respeta y no la sobrescribe. Clic para liberar."
                  className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25 cursor-pointer"
                >
                  Protegida (manual)
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed mt-1">{meta.tip}</p>
          </div>
          <button
            type="button"
            onClick={() => onResetSlot(axis, extreme, effectiveSlot)}
            title="Restaurar esta capa a valores neutros (0)"
            className="p-1.5 rounded border border-slate-700/70 text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Multi-selection relative edit bar (separate from parent-child hierarchy) */}
        {selectedSlots && selectedSlots.length > 1 && onApplyRelativeMultiDelta && (
          <div className="p-2 rounded-md bg-cyan-950/35 border border-cyan-500/35 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-cyan-200">
                Selección múltiple: {selectedSlots.length} capas
              </span>
              {onClearMultiSelect && (
                <button
                  type="button"
                  onClick={onClearMultiSelect}
                  className="text-[10px] text-cyan-300/90 hover:text-cyan-100 cursor-pointer whitespace-nowrap"
                >
                  Quitar selección
                </button>
              )}
            </div>
            <p className="text-[10px] text-slate-400 leading-snug">
              Aplica ajustes relativos a cada capa usando su propio pivote (independiente de la jerarquía padre–hijo).
            </p>
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => onApplyRelativeMultiDelta({ dx: -2 })}
                className="py-1 text-[10px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 cursor-pointer"
                title="Mover -2px en X"
              >
                ΔX −2
              </button>
              <button
                type="button"
                onClick={() => onApplyRelativeMultiDelta({ dx: 2 })}
                className="py-1 text-[10px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 cursor-pointer"
                title="Mover +2px en X"
              >
                ΔX +2
              </button>
              <button
                type="button"
                onClick={() => onApplyRelativeMultiDelta({ dy: -2 })}
                className="py-1 text-[10px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 cursor-pointer"
                title="Mover -2px en Y"
              >
                ΔY −2
              </button>
              <button
                type="button"
                onClick={() => onApplyRelativeMultiDelta({ dy: 2 })}
                className="py-1 text-[10px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 cursor-pointer"
                title="Mover +2px en Y"
              >
                ΔY +2
              </button>
              <button
                type="button"
                onClick={() => onApplyRelativeMultiDelta({ scaleDelta: -0.02 })}
                className="py-1 text-[10px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 cursor-pointer"
                title="Reducir escala 2%"
              >
                Esc −2%
              </button>
              <button
                type="button"
                onClick={() => onApplyRelativeMultiDelta({ scaleDelta: 0.02 })}
                className="py-1 text-[10px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 cursor-pointer"
                title="Aumentar escala 2%"
              >
                Esc +2%
              </button>
              <button
                type="button"
                onClick={() => onApplyRelativeMultiDelta({ rotDelta: -1 })}
                className="py-1 text-[10px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 cursor-pointer"
                title="Rotar -1 grado"
              >
                Rot −1°
              </button>
              <button
                type="button"
                onClick={() => onApplyRelativeMultiDelta({ rotDelta: 1 })}
                className="py-1 text-[10px] font-mono rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 cursor-pointer"
                title="Rotar +1 grado"
              >
                Rot +1°
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => onSuggestLayer(axis, extreme, effectiveSlot)}
            title="Calcula ΔX, ΔY, escala, rotación y pivote según el tamaño real de esta pieza y su profundidad en el cilindro"
            className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded bg-blue-600/20 hover:bg-blue-600/30 text-blue-200 border border-blue-500/40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3 text-blue-400" />
            Sugerir capa (Física 2D)
          </button>

          {extreme !== 'zero' && (
            <>
              <button
                type="button"
                onClick={() => onSuggestFullPose(axis, extreme)}
                title={
                  selectedSlots && selectedSlots.length > 1
                    ? 'Aplica Auto-rig solo a las capas seleccionadas (respeta ediciones manuales)'
                    : 'Calcula todas las capas de esta pose clave usando el radio del cráneo/torso (respeta ediciones manuales)'
                }
                className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 transition-colors cursor-pointer whitespace-nowrap"
              >
                Auto-rig {extreme === 'plus1' ? '+1' : '−1'} ·{' '}
                {selectedSlots && selectedSlots.length > 1
                  ? `selección (${selectedSlots.length})`
                  : axis === 'body'
                    ? 'todo el cuerpo'
                    : `toda la cabeza (${HEAD_ANGLE_LABELS[ang]})`}
              </button>

              <button
                type="button"
                onClick={() => onMirrorToOpposite(axis, extreme, effectiveSlot)}
                className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 transition-colors cursor-pointer whitespace-nowrap"
                title="Copia esta capa al extremo opuesto invirtiendo X, rotación y borde del pivote"
              >
                <Copy className="w-3 h-3 text-slate-400" />
                Simetrizar a {extreme === 'plus1' ? '−1' : '+1'}
              </button>
            </>
          )}
        </div>

        {!isBodyAxis && onToggleHairArcRotation && (
          <label
            title="Por defecto desactivado para no inclinar el cabello en personajes nuevos. Actívalo solo si quieres rotación de arco en pelo frontal y mechón central."
            className="flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer select-none pt-0.5"
          >
            <input
              type="checkbox"
              checked={includeHairArcRotation}
              onChange={(e) => onToggleHairArcRotation(e.target.checked)}
              className="rounded border-slate-600 bg-slate-900 text-blue-500 focus:ring-0"
            />
            <span>Arco de cabello (rotación opcional en Auto-rig)</span>
          </label>
        )}

        {autoRigNotice && (
          <div className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1.5 leading-snug">
            {autoRigNotice}
          </div>
        )}
      </div>

      {/* Simplified Deterministic Arm Rules:
          - Upper-Arm link + Elbow order saved ONCE PER POSE (stable key: side + poseId)
          - Fine Forearm transforms saved PER VIEW (stable key: view + side + poseId) */}
      {isArmSlot && onUpdateArmConfig && (
        <div className="p-2.5 rounded-lg bg-[#0F172A]/90 border border-slate-800 space-y-2.5">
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
            const upperOptions = (
              (activeArmSide === 'Right'
                ? capabilities?.availableUpperArmsRight
                : capabilities?.availableUpperArmsLeft) || []
            ).filter((u) => u.pass === pass);
            const allUpperFallback = (
              (activeArmSide === 'Right'
                ? capabilities?.availableUpperArmsRight
                : capabilities?.availableUpperArmsLeft) || []
            );
            const usableUpperOptions =
              upperOptions.length > 0 ? upperOptions : allUpperFallback;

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
                      <span className="text-[11px] font-semibold text-slate-200 truncate">
                        {roleInfo.label}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-500/35 text-[9px] font-mono text-blue-300 shrink-0">
                        Solo {HEAD_ANGLE_LABELS[ang]}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Carpeta PSD:{' '}
                      <span className="text-slate-200 font-medium">
                        {pass === 'Behind'
                          ? 'Detrás del torso (Under)'
                          : 'Delante del torso (Over)'}
                      </span>
                    </div>
                  </div>
                  {(linkRule.hasPoseOverride || linkRule.hasViewOverride) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (linkRule.hasViewOverride) updateViewFineTransform(null);
                        else updatePoseLink(null);
                      }}
                      className="text-[10px] text-amber-300/90 hover:text-amber-200 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {linkRule.hasViewOverride ? 'Restaurar vista' : 'Restaurar pose'}
                    </button>
                  )}
                </div>

                {/* Quick selector for the active arm pose / Forearm right in Studio */}
                {availableArmPosesForView.length > 0 && onChangeArmPose && (
                  <label className="block space-y-1">
                    <span className="text-[10px] text-slate-400 block">
                      Pose / Antebrazo editando ({HEAD_ANGLE_LABELS[ang]})
                    </span>
                    <select
                      value={poseId}
                      onChange={(e) => onChangeArmPose(activeArmSide, e.target.value)}
                      className="w-full px-2 py-1 text-xs bg-[#141C2B] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
                    >
                      {availableArmPosesForView.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.pass === 'Behind' ? 'Detrás' : 'Delante'} ·{' '}
                          {formatArmPoseLabelClean(p)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {activeArmPoseInfo?.isSplit ? (
                  <>
                    {/* Segmented toggle: Upper-Arm (Padre) vs Forearm (Hijo) */}
                    <div className="space-y-1 pt-0.5">
                      <span className="text-[10px] text-slate-400 block">
                        Segmento a posicionar ({HEAD_ANGLE_LABELS[ang]})
                      </span>
                      <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#141C2B] border border-slate-800 rounded">
                        <button
                          type="button"
                          onClick={() => setActiveArmEditTarget('upper')}
                          className={`py-1.5 px-2 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                            activeArmEditTarget === 'upper'
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Upper-Arm (Padre)
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveArmEditTarget('forearm')}
                          className={`py-1.5 px-2 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                            activeArmEditTarget === 'forearm'
                              ? 'bg-cyan-600 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Forearm (Hijo)
                        </button>
                      </div>
                    </div>

                    {/* 1:1 Upper-Arm Binding (guardado UNA VEZ por pose) */}
                    <label className="block space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-slate-400">
                          Brazo Superior (Upper-Arm)
                        </span>
                        <span className="text-[9px] font-mono text-slate-500">
                          Guardado por pose
                        </span>
                      </div>
                      <select
                        value={linkRule.upperArmPath || 'none'}
                        onChange={(e) => updatePoseLink({ upperArmPath: e.target.value })}
                        className="w-full px-2 py-1 text-xs bg-[#141C2B] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
                      >
                        <option value="none">Ninguno (solo antebrazo)</option>
                        {usableUpperOptions.map((u) => (
                          <option key={u.path} value={u.path}>
                            {u.key} ({u.pass === 'Behind' ? 'Under' : 'Over'})
                          </option>
                        ))}
                      </select>
                    </label>

                    {/* Plain-language Elbow Order (guardado UNA VEZ por pose) */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-slate-400">
                          En el codo, ¿qué se ve encima?
                        </span>
                        <span className="text-[9px] font-mono text-slate-500">
                          Sugerido:{' '}
                          {linkRule.suggestedElbowOrder === 'upper_over_forearm'
                            ? 'Brazo sup.'
                            : 'Antebrazo'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#141C2B] border border-slate-800 rounded">
                        <button
                          type="button"
                          onClick={() => updatePoseLink({ elbowOrder: 'forearm_over_upper' })}
                          className={`py-1.5 px-2 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                            linkRule.elbowOrder === 'forearm_over_upper'
                              ? 'bg-blue-600/85 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Antebrazo encima
                        </button>
                        <button
                          type="button"
                          onClick={() => updatePoseLink({ elbowOrder: 'upper_over_forearm' })}
                          className={`py-1.5 px-2 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                            linkRule.elbowOrder === 'upper_over_forearm'
                              ? 'bg-blue-600/85 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Brazo sup. encima
                        </button>
                      </div>
                    </div>

                    {/* Exact Child Transform Editor when Forearm (Hijo) is selected */}
                    {activeArmEditTarget === 'forearm' && (
                      <div className="pt-2 border-t border-cyan-500/25 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-cyan-200">
                            Posición exacta de Forearm ({HEAD_ANGLE_LABELS[ang]})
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
                            className="text-[10px] text-amber-300/90 hover:text-amber-200 cursor-pointer whitespace-nowrap"
                          >
                            Restaurar Forearm
                          </button>
                        </div>
                        <p className="text-[10px] text-slate-400 leading-relaxed">
                          El antebrazo hereda las transformaciones del Upper-Arm. Estos ajustes finos
                          solo afectan a esta pose en {HEAD_ANGLE_LABELS[ang]}.
                        </p>

                        <SliderRow
                          label="Desplazamiento Forearm ΔX"
                          value={linkRule.offsetX}
                          min={-200}
                          max={200}
                          step={1}
                          unit="px"
                          onChange={(offsetX) => updateViewFineTransform({ offsetX })}
                        />
                        <SliderRow
                          label="Desplazamiento Forearm ΔY"
                          value={linkRule.offsetY}
                          min={-200}
                          max={200}
                          step={1}
                          unit="px"
                          onChange={(offsetY) => updateViewFineTransform({ offsetY })}
                        />
                        <SliderRow
                          label="Rotación Forearm"
                          value={linkRule.rotDeg}
                          min={-180}
                          max={180}
                          step={1}
                          unit="°"
                          onChange={(rotDeg) => updateViewFineTransform({ rotDeg })}
                        />
                        <SliderRow
                          label="Escala Horizontal Forearm"
                          value={linkRule.scaleX}
                          min={0.5}
                          max={1.5}
                          step={0.01}
                          unit="%"
                          displayValue={(linkRule.scaleX * 100).toFixed(0)}
                          onChange={(scaleX) => updateViewFineTransform({ scaleX })}
                        />
                        <SliderRow
                          label="Escala Vertical Forearm"
                          value={linkRule.scaleY}
                          min={0.5}
                          max={1.5}
                          step={0.01}
                          unit="%"
                          displayValue={(linkRule.scaleY * 100).toFixed(0)}
                          onChange={(scaleY) => updateViewFineTransform({ scaleY })}
                        />

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <label className="space-y-1">
                            <span className="text-[10px] text-slate-400 block">
                              Pivote Codo X%
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={2}
                              value={Math.round((linkRule.elbowPivotNorm?.x ?? 0.5) * 100)}
                              onChange={(e) =>
                                updateViewFineTransform({
                                  elbowPivotNorm: {
                                    x: Math.max(0, Math.min(1, Number(e.target.value) / 100)),
                                    y: linkRule.elbowPivotNorm?.y ?? 0.12,
                                  },
                                })
                              }
                              className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#141C2B] border border-slate-700 rounded text-slate-100"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[10px] text-slate-400 block">
                              Pivote Codo Y%
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={2}
                              value={Math.round((linkRule.elbowPivotNorm?.y ?? 0.12) * 100)}
                              onChange={(e) =>
                                updateViewFineTransform({
                                  elbowPivotNorm: {
                                    x: linkRule.elbowPivotNorm?.x ?? 0.5,
                                    y: Math.max(0, Math.min(1, Number(e.target.value) / 100)),
                                  },
                                })
                              }
                              className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#141C2B] border border-slate-700 rounded text-slate-100"
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    {/* Collapsible Fine-Tuning */}
                    <div className="pt-1 border-t border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => setArmAdvancedOpen((v) => !v)}
                        className="w-full flex items-center justify-between text-[10px] text-slate-400 hover:text-slate-200 py-0.5 cursor-pointer"
                      >
                        <span>Ajuste fino (límites de codo y pivote)</span>
                        {armAdvancedOpen ? (
                          <ChevronDown className="w-3 h-3" />
                        ) : (
                          <ChevronRight className="w-3 h-3" />
                        )}
                      </button>

                      {armAdvancedOpen && (
                        <div className="mt-2 space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                              <span className="text-[10px] text-slate-400 block">Codo Mín (°)</span>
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
                                className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#141C2B] border border-slate-700 rounded text-slate-100"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[10px] text-slate-400 block">Codo Máx (°)</span>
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
                                className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#141C2B] border border-slate-700 rounded text-slate-100"
                              />
                            </label>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                              <span className="text-[10px] text-slate-400 block">
                                Pivote Codo X%
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={2}
                                value={Math.round((linkRule.elbowPivotNorm?.x ?? 0.5) * 100)}
                                onChange={(e) =>
                                  updateViewFineTransform({
                                    elbowPivotNorm: {
                                      x: Math.max(0, Math.min(1, Number(e.target.value) / 100)),
                                      y: linkRule.elbowPivotNorm?.y ?? 0.12,
                                    },
                                  })
                                }
                                className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#141C2B] border border-slate-700 rounded text-slate-100"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[10px] text-slate-400 block">
                                Pivote Codo Y%
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={2}
                                value={Math.round((linkRule.elbowPivotNorm?.y ?? 0.12) * 100)}
                                onChange={(e) =>
                                  updateViewFineTransform({
                                    elbowPivotNorm: {
                                      x: linkRule.elbowPivotNorm?.x ?? 0.5,
                                      y: Math.max(0, Math.min(1, Number(e.target.value) / 100)),
                                    },
                                  })
                                }
                                className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-[#141C2B] border border-slate-700 rounded text-slate-100"
                              />
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    Esta pose es de 1 pieza completa. Su profundidad respecto al torso viene fijada
                    por su carpeta PSD ({pass === 'Behind' ? 'Under' : 'Over'}).
                  </p>
                )}
              </>
            );
          })()}
        </div>
      )}

      {/* Configurable Parent-Child Hierarchy */}
      {onUpdateParentRule && (
        <div className="p-2.5 rounded-lg bg-[#0F172A]/90 border border-slate-800 space-y-2.5">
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
                    <span className="text-[11px] font-semibold text-slate-200 whitespace-nowrap">
                      Jerarquía Padre–Hijo
                    </span>
                    <span className="text-[10px] text-slate-400 truncate">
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
                      className="text-[10px] text-amber-300/90 hover:text-amber-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {hierarchyScope === 'view'
                        ? 'Quitar override vista'
                        : 'Restaurar predefinido'}
                    </button>
                  )}
                </div>

                {/* Scope selector: Global vs Current View */}
                <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#141C2B] border border-slate-800 rounded">
                  <button
                    type="button"
                    onClick={() => setHierarchyScope('global')}
                    className={`py-1 px-1.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                      hierarchyScope === 'global'
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Todas las vistas
                  </button>
                  <button
                    type="button"
                    onClick={() => setHierarchyScope('view')}
                    className={`py-1 px-1.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                      hierarchyScope === 'view'
                        ? 'bg-blue-600/80 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Solo {HEAD_ANGLE_LABELS[ang]}
                    {hasViewOverride ? ' *' : ''}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <label
                    htmlFor="slot-parent-select"
                    className="text-[11px] text-slate-400 shrink-0"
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
                    className="flex-1 min-w-0 px-2 py-1 text-xs bg-[#1E293B] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-blue-500"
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
                          className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none"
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
                            className="rounded border-slate-600 bg-slate-900 text-blue-500 focus:ring-0"
                          />
                          <span>{lbl}</span>
                        </label>
                      ))}
                    </div>

                    {/* Socket Anchor Config (Auto vs Manual) */}
                    <div className="pt-2 border-t border-slate-800/80 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-300 whitespace-nowrap">
                          Anclaje (Socket)
                        </span>
                        <div className="flex items-center gap-1 p-0.5 bg-[#141C2B] border border-slate-800 rounded">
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
                                ? 'bg-slate-700 text-white'
                                : 'text-slate-400 hover:text-slate-200'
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
                                ? 'bg-emerald-600/85 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Manual
                          </button>
                        </div>
                      </div>

                      {socketMode === 'manual' && (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-5 gap-1">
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
                                className="py-1 text-[10px] rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700/70 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-slate-400">Ancla X en Padre</span>
                              <span className="font-mono tabular-nums text-emerald-300">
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
                              <span className="text-slate-400">Ancla Y en Padre</span>
                              <span className="font-mono tabular-nums text-emerald-300">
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
                    className="flex items-center gap-1.5 pt-1.5 border-t border-slate-800/80 text-[10px] text-slate-400 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={isAdditive}
                      onChange={(e) =>
                        onUpdateHierarchyMode(
                          e.target.checked ? 'additive_from_bind' : 'socket_deltas_only'
                        )
                      }
                      className="rounded border-slate-600 bg-slate-900 text-blue-500 focus:ring-0"
                    />
                    <span>Heredar también poses ±1 del padre (modo estricto)</span>
                  </label>
                )}

                {onUpdateBridgePose && (() => {
                  const views = getAvailableAnglesFromCapabilities(capabilities);
                  if (views.length < 2) return null;
                  const pairs: Array<{ from: HeadAngle; to: HeadAngle; key: string }> = [];
                  for (const other of views) {
                    if (other === ang) continue;
                    if (ang !== 'fr' && other !== 'fr') continue;
                    pairs.push({
                      from: ang,
                      to: other,
                      key: getBridgePosePairKey(ang, other),
                    });
                    pairs.push({
                      from: other,
                      to: ang,
                      key: getBridgePosePairKey(other, ang),
                    });
                  }
                  if (pairs.length === 0) return null;
                  return (
                    <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                      <div className="text-[10px] font-medium text-slate-400">
                        Pose puente entre vistas (animación limitada)
                      </div>
                      <div className="space-y-1">
                        {pairs.map(({ from, to, key }) => {
                          const cfg = rigDefinition?.bridgePoses?.[key];
                          const selectVal =
                            cfg?.mode === 'off'
                              ? 'off'
                              : cfg?.mode === 'custom'
                                ? cfg.yaw === 1
                                  ? 'pos1'
                                  : 'neg1'
                                : 'auto';
                          return (
                            <div
                              key={key}
                              className="flex items-center justify-between gap-2 text-[10px]"
                            >
                              <span className="text-slate-300 truncate">
                                {HEAD_ANGLE_LABELS[from]} → {HEAD_ANGLE_LABELS[to]}
                              </span>
                              <select
                                aria-label={`Pose puente ${from} a ${to}`}
                                value={selectVal}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (v === 'auto') {
                                    onUpdateBridgePose(key, null);
                                  } else if (v === 'off') {
                                    onUpdateBridgePose(key, { mode: 'off' });
                                  } else if (v === 'neg1') {
                                    onUpdateBridgePose(key, {
                                      mode: 'custom',
                                      yaw: -1,
                                      bodyTurn: -1,
                                    });
                                  } else {
                                    onUpdateBridgePose(key, {
                                      mode: 'custom',
                                      yaw: 1,
                                      bodyTurn: 1,
                                    });
                                  }
                                }}
                                className="px-1.5 py-0.5 text-[10px] bg-[#0F172A] border border-slate-700 rounded text-slate-200 shrink-0"
                              >
                                <option value="auto">Auto</option>
                                <option value="neg1">Extremo −1</option>
                                <option value="pos1">Extremo +1</option>
                                <option value="off">Corte directo</option>
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </>
            );
          })()}
        </div>
      )}

      {!(isArmSlot && activeArmPoseInfo?.isSplit && activeArmEditTarget === 'forearm') && (
        <>
          {/* 9-Point Pivot Anchor */}
          <div className="space-y-2 pb-3 border-b border-slate-800/80">
            <div className="text-xs font-medium text-slate-300">Pivote de Transformación (Ancla)</div>
            <Pivot9Selector
              value={currentTransform.pivot9}
              onChange={(pivot9) => update({ pivot9 })}
            />
          </div>

          {/* Translation, Scale, Rotation Sliders */}
          <div className="space-y-3 pb-3 border-b border-slate-800/80">
            <SliderRow
              label="Desplazamiento Horizontal (ΔX)"
              value={currentTransform.dx}
              min={-90}
              max={90}
              step={0.5}
              unit="px"
              onChange={(dx) => update({ dx })}
            />
            <SliderRow
              label="Desplazamiento Vertical (ΔY)"
              value={currentTransform.dy}
              min={-90}
              max={90}
              step={0.5}
              unit="px"
              onChange={(dy) => update({ dy })}
            />
            <SliderRow
              label={
                effectiveSlot === 'farEye' || effectiveSlot === 'farBrow'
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
            />
            <SliderRow
              label="Rotación"
              value={currentTransform.rotation}
              min={-25}
              max={25}
              step={0.2}
              unit="°"
              onChange={(rotation) => update({ rotation })}
            />
          </div>
        </>
      )}

      {/* Interpolation Curve */}
      <div className="space-y-2.5 pb-3 border-b border-slate-800/80">
        {extreme === 'zero' ? (
          <div className="text-[11px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-500/25 rounded px-2.5 py-2 leading-relaxed">
            Pose neutra de referencia (valor <span className="font-mono font-semibold">0</span>).
            Los extremos −1 y +1 interpolan suavemente partiendo desde este ajuste.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-300" htmlFor="interp-curve-select">
                Curva de Interpolación (0 → {extreme === 'plus1' ? '+1' : '−1'})
              </label>
              <select
                id="interp-curve-select"
                value={currentTransform.curve}
                onChange={(e) => update({ curve: e.target.value as InterpCurve })}
                className="px-2 py-1 text-xs bg-[#0F172A] border border-slate-700/70 rounded text-slate-100 focus:outline-none focus:border-blue-500"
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

      {/* Technical Rigging Note for JSON */}
      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-slate-300" htmlFor="slot-rig-note">
          Nota técnica para exportación JSON / IA
        </label>
        <textarea
          id="slot-rig-note"
          rows={2}
          value={currentTransform.note || ''}
          placeholder={meta.tip}
          onChange={(e) => update({ note: e.target.value })}
          className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700/70 rounded text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-blue-500 resize-none"
        />
      </div>
    </div>
  );
}

export { mirrorPivotX, k };

