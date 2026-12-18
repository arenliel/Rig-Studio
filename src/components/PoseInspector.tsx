import { Copy, RotateCcw, Sparkles } from 'lucide-react';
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
import type {
  BodySlotId,
  HeadAngle,
  HeadSlotId,
  InterpCurve,
  KeyExtreme,
  LayerKeyTransform,
  Pivot9,
  PoseAxis,
  RigCapabilities,
  RigPoseProfile,
  RigSlotId,
} from '../types/rig';
import { Pivot9Selector } from './Pivot9Selector';

interface PoseInspectorProps {
  ang: HeadAngle;
  axis: PoseAxis;
  extreme: KeyExtreme;
  selectedSlot: RigSlotId;
  profile: RigPoseProfile;
  capabilities?: RigCapabilities;
  onAxisChange: (axis: PoseAxis) => void;
  onExtremeChange: (extreme: KeyExtreme) => void;
  onSelectSlot: (slot: RigSlotId) => void;
  onUpdateTransform: (
    axis: PoseAxis,
    extreme: KeyExtreme,
    slot: RigSlotId,
    patch: Partial<LayerKeyTransform>
  ) => void;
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
  profile,
  capabilities,
  onAxisChange,
  onExtremeChange,
  onSelectSlot,
  onUpdateTransform,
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

      {/* Selected Slot Header & Tip */}
      <div className="space-y-2 pb-3 border-b border-slate-800/80">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-100 leading-tight">{meta.label}</h3>
              {isCustomSlot && (
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30">
                  Custom
                </span>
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

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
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
                title="Calcula todas las capas de esta pose clave usando el radio del cráneo/torso y paralaje cilíndrico"
                className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 transition-colors cursor-pointer whitespace-nowrap"
              >
                Auto-rig pose {extreme === 'plus1' ? '+1' : '−1'}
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
      </div>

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

