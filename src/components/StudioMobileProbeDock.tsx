import { ChevronDown, ChevronUp, Pause, Play } from 'lucide-react';
import { HEAD_ANGLE_LABELS } from '../rig/defaultProfiles';
import type { TurntableProbeMode } from '../rig/studioGroups';
import type {
  ExpressionState,
  KeyExtreme,
  PoseAxis,
  StudioAxis,
  StudioPreviewScope,
} from '../types/rig';

import type { StudioWorkMode } from './StudioModeToggleAndShortcuts';

interface StudioMobileProbeDockProps {
  workMode?: StudioWorkMode;
  expr: ExpressionState;
  expanded: boolean;
  onToggleExpand: () => void;
  sceneGestureActive: boolean;
  inspectorMode: 'groups' | 'piece';
  studioAxis: StudioAxis;
  editAxis: PoseAxis;
  previewScope: StudioPreviewScope;
  turntablePlaying: boolean;
  turntableMode: TurntableProbeMode;
  turntableActiveAxes: PoseAxis[];
  onTurntableModeChange: (next: TurntableProbeMode) => void;
  onToggleTurntable: () => void;
  onZeroAll: () => void;
  onSnapExtreme: (axis: PoseAxis, extreme: KeyExtreme) => void;
  onUpdateExpr: (patch: Partial<ExpressionState>) => void;
  onStopTurntable: () => void;
  activeAxisValue: number;
  activeAxisLabel: string;
  activeAxisKey: PoseAxis;
  onSetActiveAxisValue: (val: number) => void;
  onSnapActiveExtreme: (extreme: KeyExtreme) => void;
}

/**
 * Compact floating bottom dock over the mobile Studio canvas.
 * Keeps the character visible (collapsed height stays well under 15% of viewport)
 * while offering live scrubbing, −1/0/+1 extremes, continuous playback, and expand.
 */
export function StudioMobileProbeDock({
  workMode = 'rigging',
  expr,
  expanded,
  onToggleExpand,
  sceneGestureActive,
  inspectorMode,
  studioAxis,
  editAxis,
  previewScope,
  turntablePlaying,
  turntableMode,
  turntableActiveAxes,
  onTurntableModeChange,
  onToggleTurntable,
  onZeroAll,
  onSnapExtreme,
  onUpdateExpr,
  onStopTurntable,
  activeAxisValue,
  activeAxisLabel,
  activeAxisKey,
  onSetActiveAxisValue,
  onSnapActiveExtreme,
}: StudioMobileProbeDockProps) {
  const hideRiggingCalibration = sceneGestureActive || workMode === 'acting';
  const fmt = (v: number) => (v >= 0 ? `+${v.toFixed(2)}` : v.toFixed(2));
  const headMaxDeg = expr.ang === 'profile' ? 20 : 22;
  const bodyMaxDeg = expr.ang === 'profile' ? 11 : 14;

  const axisRows: Array<{
    axis: PoseAxis;
    label: string;
    value: number;
    set: (v: number) => void;
  }> = [
    {
      axis: 'yaw',
      label: 'Yaw',
      value: expr.yaw,
      set: (v) => onUpdateExpr({ yaw: v }),
    },
    {
      axis: 'pitch',
      label: 'Pitch',
      value: expr.pitch,
      set: (v) => onUpdateExpr({ pitch: v }),
    },
    {
      axis: 'body',
      label: 'Giro cuerpo',
      value: expr.bodyTurn,
      set: (v) => onUpdateExpr({ bodyTurn: v }),
    },
    {
      axis: 'bodyPitch',
      label: 'Inclinación',
      value: expr.bodyPitch ?? 0,
      set: (v) => onUpdateExpr({ bodyPitch: v }),
    },
  ];

  return (
    <div
      className="lg:hidden absolute left-2 right-2 bottom-2 z-20 rounded-xl border border-md-outline-variant bg-md-surface-container/95 backdrop-blur-md shadow-lg overflow-hidden"
      aria-label="Barra flotante de prueba de giros"
    >
      {/* Expanded multi-axis panel (opens above the mini bar) */}
      {expanded && (
        <div className="max-h-[46dvh] overflow-y-auto studio-scroll px-3 pt-2.5 pb-2 border-b border-md-outline-variant space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-md-on-surface-variant truncate">
              Todos los ejes · {HEAD_ANGLE_LABELS[expr.ang]}
            </span>
            <button
              type="button"
              onClick={onZeroAll}
              className="min-h-[34px] px-2.5 text-[11px] font-medium rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface cursor-pointer whitespace-nowrap shrink-0"
            >
              Todo a 0
            </button>
          </div>

          {!hideRiggingCalibration && (
            <select
              value={turntableMode}
              onChange={(e) => onTurntableModeChange(e.target.value as TurntableProbeMode)}
              aria-label="Modo de giro automático"
              className="w-full min-h-[38px] px-2.5 text-[11px] rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface"
            >
              <option value="active_axis">
                {inspectorMode === 'groups'
                  ? `Contexto actual (${studioAxis === 'yaw' ? 'Yaw' : 'Pitch'} · ${
                      previewScope === 'both'
                        ? 'Ambos'
                        : previewScope === 'head'
                          ? 'Cabeza'
                          : 'Cuerpo'
                    })`
                  : `Eje de pieza (${
                      editAxis === 'yaw'
                        ? 'Yaw Cabeza'
                        : editAxis === 'pitch'
                          ? 'Pitch Cabeza'
                          : editAxis === 'body'
                            ? 'Giro Cuerpo'
                            : 'Pitch Cuerpo'
                    })`}
              </option>
              <option value="full_rig">
                Todo el rig (
                {previewScope === 'head'
                  ? 'Solo Cabeza'
                  : previewScope === 'body'
                    ? 'Solo Cuerpo'
                    : 'Yaw + Pitch'}
                )
              </option>
              <option value="orbit_3d">Órbita 3D</option>
              <option value="bow_combo">Inclinación + Giro</option>
              <option value="roll_nod_combo">Ladeo + Asentir</option>
              <option value="body_pitch_stress">Estrés doble eje</option>
              <option value="full_3axis_stress">Estrés 3 ejes</option>
            </select>
          )}

          <div className="space-y-2">
            {axisRows.map((row) => {
              const isActive = turntableActiveAxes.includes(row.axis);
              return (
                <div
                  key={row.axis}
                  className={`space-y-1 rounded-lg px-2 py-1 ${
                    isActive
                      ? row.axis === 'bodyPitch'
                        ? 'bg-emerald-500/15 ring-1 ring-emerald-600/35 dark:ring-emerald-500/35'
                        : 'bg-md-primary/15 ring-1 ring-md-primary/40'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className={`font-medium truncate ${
                        isActive ? 'text-md-primary' : 'text-md-on-surface'
                      }`}
                    >
                      {row.label}
                    </span>
                    <div className="flex items-center gap-1 font-mono tabular-nums shrink-0">
                      {!hideRiggingCalibration && (
                        <>
                          <button
                            type="button"
                            onClick={() => onSnapExtreme(row.axis, 'minus1')}
                            className="min-h-[30px] min-w-[30px] rounded-md bg-md-surface-high text-md-on-surface text-[10px] cursor-pointer"
                          >
                            −1
                          </button>
                          <button
                            type="button"
                            onClick={() => onSnapExtreme(row.axis, 'zero')}
                            className="min-h-[30px] min-w-[30px] rounded-md bg-md-surface-high text-md-on-surface text-[10px] cursor-pointer"
                          >
                            0
                          </button>
                          <button
                            type="button"
                            onClick={() => onSnapExtreme(row.axis, 'plus1')}
                            className="min-h-[30px] min-w-[30px] rounded-md bg-md-surface-high text-md-on-surface text-[10px] cursor-pointer"
                          >
                            +1
                          </button>
                        </>
                      )}
                      <span className="w-10 text-right text-md-primary text-[10px]">
                        {fmt(row.value)}
                      </span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={row.value}
                    onChange={(e) => {
                      onStopTurntable();
                      row.set(parseFloat(e.target.value));
                    }}
                    className="studio-slider"
                  />
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-md-outline-variant grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-md-on-surface-variant">Ladeo cabeza</span>
                <span className="font-mono tabular-nums text-violet-700 dark:text-violet-300">
                  {Math.round((expr.headRoll ?? 0) * headMaxDeg)}°
                </span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={expr.headRoll ?? 0}
                onChange={(e) => {
                  onStopTurntable();
                  onUpdateExpr({ headRoll: parseFloat(e.target.value) });
                }}
                className="studio-slider"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-md-on-surface-variant">Ladeo torso</span>
                <span className="font-mono tabular-nums text-violet-700 dark:text-violet-300">
                  {Math.round((expr.bodyRoll ?? 0) * bodyMaxDeg)}°
                </span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={expr.bodyRoll ?? 0}
                onChange={(e) => {
                  onStopTurntable();
                  onUpdateExpr({ bodyRoll: parseFloat(e.target.value) });
                }}
                className="studio-slider"
              />
            </div>
          </div>
        </div>
      )}

      {/* Always-visible compact mini strip (≤ 15% mobile viewport height) */}
      <div className="px-2.5 py-1.5 space-y-1">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-medium text-md-on-surface truncate">{activeAxisLabel}</span>
            <span aria-hidden="true" className="text-md-outline">
              ·
            </span>
            <span className="font-mono tabular-nums text-md-primary shrink-0">
              {fmt(activeAxisValue)}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!hideRiggingCalibration && (
              <>
                <button
                  type="button"
                  onClick={() => onSnapActiveExtreme('minus1')}
                  aria-label={`${activeAxisLabel} −1`}
                  className="min-h-[34px] min-w-[34px] rounded-lg bg-md-surface-high active:bg-amber-600 active:text-white text-md-on-surface font-mono tabular-nums text-[11px] cursor-pointer"
                >
                  −1
                </button>
                <button
                  type="button"
                  onClick={() => onSnapActiveExtreme('zero')}
                  aria-label={`${activeAxisLabel} 0`}
                  className="min-h-[34px] min-w-[34px] rounded-lg bg-md-surface-high active:bg-emerald-600 active:text-white text-md-on-surface font-mono tabular-nums text-[11px] cursor-pointer"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => onSnapActiveExtreme('plus1')}
                  aria-label={`${activeAxisLabel} +1`}
                  className="min-h-[34px] min-w-[34px] rounded-lg bg-md-surface-high active:bg-md-primary active:text-md-on-primary text-md-on-surface font-mono tabular-nums text-[11px] cursor-pointer"
                >
                  +1
                </button>
              </>
            )}
            {!sceneGestureActive && (
              <button
                type="button"
                onClick={onToggleTurntable}
                aria-label={turntablePlaying ? 'Pausar giro' : 'Probar giro'}
                className={`min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg cursor-pointer ${
                  turntablePlaying ? 'bg-amber-600 text-white' : 'bg-md-primary text-md-on-primary'
                }`}
              >
                {turntablePlaying ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onToggleExpand}
              aria-label={expanded ? 'Contraer controles de giro' : 'Expandir controles de giro'}
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface cursor-pointer"
            >
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        <input
          type="range"
          min={-1}
          max={1}
          step={0.02}
          value={activeAxisValue}
          aria-label={`Deslizador de ${activeAxisLabel}`}
          onChange={(e) => {
            onStopTurntable();
            onSetActiveAxisValue(parseFloat(e.target.value));
          }}
          className="studio-slider"
          data-active-axis={activeAxisKey}
        />
      </div>
    </div>
  );
}
