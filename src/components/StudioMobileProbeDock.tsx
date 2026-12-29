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
import { M3SliderTrack } from './M3Controls';

interface StudioMobileProbeDockProps {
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
 * Compact floating bottom dock over the mobile Estudio canvas.
 */
export function StudioMobileProbeDock({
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
  const hideRiggingCalibration = sceneGestureActive;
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
      className="lg:hidden absolute left-2.5 right-2.5 bottom-2.5 z-20 rounded-2xl border border-md-outline-variant/60 bg-md-surface-container/95 backdrop-blur-md md-elevation-3 overflow-hidden"
      aria-label="Barra flotante de prueba de giros"
    >
      {expanded && (
        <div className="max-h-[46dvh] overflow-y-auto studio-scroll px-3 pt-3 pb-2.5 border-b border-md-outline-variant/60 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-md-on-surface-variant truncate">
              Todos los ejes · {HEAD_ANGLE_LABELS[expr.ang]}
            </span>
            <button
              type="button"
              onClick={onZeroAll}
              className="min-h-[34px] px-3 text-[11px] font-medium rounded-full border border-md-outline-variant/70 bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high cursor-pointer whitespace-nowrap shrink-0"
            >
              Todo a 0
            </button>
          </div>

          {!hideRiggingCalibration && (
            <select
              value={turntableMode}
              onChange={(e) => onTurntableModeChange(e.target.value as TurntableProbeMode)}
              aria-label="Modo de giro automático"
              className="w-full min-h-[38px] px-3 text-xs rounded-xl border border-md-outline-variant/70 bg-md-surface-lowest text-md-on-surface"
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
                  className={`space-y-1.5 rounded-2xl px-2.5 py-2 transition-colors ${
                    isActive
                      ? 'bg-md-secondary-container/60 ring-1 ring-md-primary/40'
                      : 'bg-md-surface-low/60'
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
                            className="min-h-[30px] min-w-[30px] rounded-full bg-md-surface-high text-md-on-surface text-[11px] cursor-pointer"
                          >
                            −1
                          </button>
                          <button
                            type="button"
                            onClick={() => onSnapExtreme(row.axis, 'zero')}
                            className="min-h-[30px] min-w-[30px] rounded-full bg-md-surface-high text-md-on-surface text-[11px] cursor-pointer"
                          >
                            0
                          </button>
                          <button
                            type="button"
                            onClick={() => onSnapExtreme(row.axis, 'plus1')}
                            className="min-h-[30px] min-w-[30px] rounded-full bg-md-surface-high text-md-on-surface text-[11px] cursor-pointer"
                          >
                            +1
                          </button>
                        </>
                      )}
                      <span className="w-11 text-right text-md-primary font-medium text-[11px]">
                        {fmt(row.value)}
                      </span>
                    </div>
                  </div>
                  <M3SliderTrack
                    min={-1}
                    max={1}
                    step={0.02}
                    value={row.value}
                    neutralValue={0}
                    onChange={(v) => {
                      onStopTurntable();
                      row.set(v);
                    }}
                    onReset={() => {
                      onStopTurntable();
                      row.set(0);
                    }}
                  />
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-md-outline-variant/60 grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-md-on-surface-variant">Ladeo cabeza</span>
                <span className="font-mono tabular-nums text-md-primary font-medium">
                  {Math.round((expr.headRoll ?? 0) * headMaxDeg)}°
                </span>
              </div>
              <M3SliderTrack
                min={-1}
                max={1}
                step={0.02}
                value={expr.headRoll ?? 0}
                neutralValue={0}
                onChange={(v) => {
                  onStopTurntable();
                  onUpdateExpr({ headRoll: v });
                }}
                onReset={() => {
                  onStopTurntable();
                  onUpdateExpr({ headRoll: 0 });
                }}
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-md-on-surface-variant">Ladeo torso</span>
                <span className="font-mono tabular-nums text-md-primary font-medium">
                  {Math.round((expr.bodyRoll ?? 0) * bodyMaxDeg)}°
                </span>
              </div>
              <M3SliderTrack
                min={-1}
                max={1}
                step={0.02}
                value={expr.bodyRoll ?? 0}
                neutralValue={0}
                onChange={(v) => {
                  onStopTurntable();
                  onUpdateExpr({ bodyRoll: v });
                }}
                onReset={() => {
                  onStopTurntable();
                  onUpdateExpr({ bodyRoll: 0 });
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Always-visible compact mini strip */}
      <div className="px-3 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-medium text-md-on-surface truncate">{activeAxisLabel}</span>
            <span aria-hidden="true" className="text-md-outline">
              ·
            </span>
            <span className="font-mono tabular-nums text-md-primary font-medium shrink-0">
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
                  className="min-h-[34px] min-w-[34px] rounded-full bg-md-surface-high active:bg-md-secondary-container text-md-on-surface font-mono tabular-nums text-[11px] font-medium cursor-pointer"
                >
                  −1
                </button>
                <button
                  type="button"
                  onClick={() => onSnapActiveExtreme('zero')}
                  aria-label={`${activeAxisLabel} 0`}
                  className="min-h-[34px] min-w-[34px] rounded-full bg-md-surface-high active:bg-md-secondary-container text-md-on-surface font-mono tabular-nums text-[11px] font-medium cursor-pointer"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => onSnapActiveExtreme('plus1')}
                  aria-label={`${activeAxisLabel} +1`}
                  className="min-h-[34px] min-w-[34px] rounded-full bg-md-surface-high active:bg-md-primary active:text-md-on-primary text-md-on-surface font-mono tabular-nums text-[11px] font-medium cursor-pointer"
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
                className={`min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-full cursor-pointer ${
                  turntablePlaying
                    ? 'bg-md-tertiary text-md-on-tertiary'
                    : 'bg-md-primary text-md-on-primary'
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
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-full border border-md-outline-variant/70 bg-md-surface-lowest text-md-on-surface cursor-pointer"
            >
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        <M3SliderTrack
          min={-1}
          max={1}
          step={0.02}
          value={activeAxisValue}
          neutralValue={0}
          ariaLabel={`Deslizador de ${activeAxisLabel}`}
          onChange={(v) => {
            onStopTurntable();
            onSetActiveAxisValue(v);
          }}
          onReset={() => {
            onStopTurntable();
            onSetActiveAxisValue(0);
          }}
          data-active-axis={activeAxisKey}
        />
      </div>
    </div>
  );
}
