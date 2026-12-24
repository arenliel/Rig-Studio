import { Sparkles, X } from 'lucide-react';
import { HEAD_ANGLE_LABELS } from '../rig/defaultProfiles';
import type { GestureAction, GestureBeat, ViewBeat } from '../rig/sceneDirector';
import type { CameraViewId, HeadAngle } from '../types/rig';

interface SceneMobileQuickSheetProps {
  isOpen: boolean;
  onClose: () => void;
  activeViewBeat: ViewBeat | null;
  activeGestureBeat: GestureBeat | null;
  availableViews: HeadAngle[];
  gestures: GestureAction[];
  mouthCharts: string[];
  onUpdateViewBeat: (patch: Partial<ViewBeat>) => void;
  onUpdateGestureBeat: (patch: Partial<GestureBeat>) => void;
  onUpdateMouthChart: (chart: string) => void;
  onOpenAi: () => void;
}

const FRAMING_LABELS: Array<{ id: CameraViewId; label: string }> = [
  { id: 'full', label: 'Completo' },
  { id: 'bust', label: 'Busto' },
  { id: 'face', label: 'Cara' },
  { id: 'head', label: 'Cabeza' },
];

export function SceneMobileQuickSheet({
  isOpen,
  onClose,
  activeViewBeat,
  activeGestureBeat,
  availableViews,
  gestures,
  mouthCharts,
  onUpdateViewBeat,
  onUpdateGestureBeat,
  onUpdateMouthChart,
  onOpenAi,
}: SceneMobileQuickSheetProps) {
  if (!isOpen) return null;
  const activeMouthChart = activeGestureBeat?.overrides?.mouthChart || '';

  return (
    <div
      className="fixed inset-0 z-50 md:hidden flex flex-col justify-end bg-black/45"
      onClick={onClose}
    >
      <div
        className="w-full max-h-[78dvh] overflow-y-auto studio-scroll rounded-t-3xl border-t border-md-outline-variant bg-md-surface-high shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 px-4 pt-3 pb-2.5 bg-md-surface-high border-b border-md-outline-variant flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-md-on-surface">Director rápido</div>
            <div className="text-[11px] text-md-on-surface-variant">
              {activeViewBeat
                ? `${activeViewBeat.startSec.toFixed(1)}s – ${activeViewBeat.endSec.toFixed(1)}s`
                : 'Sin bloque activo'}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAi();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary text-md-on-primary cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              IA
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="p-2 rounded-lg text-md-on-surface-variant hover:bg-md-surface-container cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4 text-xs">
          {/* Ángulo de vista */}
          {activeViewBeat && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-md-on-surface">Ángulo del personaje</div>
              <div className="grid grid-cols-3 gap-1.5">
                {availableViews.map((ang) => (
                  <button
                    key={ang}
                    type="button"
                    onClick={() => onUpdateViewBeat({ ang })}
                    className={`min-h-[40px] px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      activeViewBeat.ang === ang
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                    }`}
                  >
                    {HEAD_ANGLE_LABELS[ang]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Encuadre */}
          {activeViewBeat && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-md-on-surface">Encuadre</div>
              <div className="grid grid-cols-4 gap-1.5">
                {FRAMING_LABELS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onUpdateViewBeat({ framing: f.id })}
                    className={`min-h-[40px] px-1.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      activeViewBeat.framing === f.id
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Chart de boca */}
          {activeGestureBeat && mouthCharts.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-md-on-surface">Boca (chart del bloque)</div>
              <div className="flex flex-wrap gap-1.5">
                {mouthCharts.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => onUpdateMouthChart(ch)}
                    className={`min-h-[38px] px-3 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      activeMouthChart === ch
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Gesto / Expresión rápida */}
          {activeGestureBeat && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-md-on-surface">Gesto / Expresión</div>
              <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto studio-scroll pr-0.5">
                {gestures.slice(0, 16).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onUpdateGestureBeat({ gestureId: g.id })}
                    className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border text-left text-[11px] truncate cursor-pointer transition-colors ${
                      activeGestureBeat.gestureId === g.id
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-medium'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                    }`}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
