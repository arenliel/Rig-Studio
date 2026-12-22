import { useEffect, useMemo, useRef } from 'react';
import { ArrowLeftRight, Maximize2, Minimize2, X } from 'lucide-react';
import { HEAD_ANGLE_LABELS } from '../rig/defaultProfiles';
import { paintRigStage } from '../rig/renderer';
import type {
  ExpressionState,
  HeadAngle,
  RigAssetBundle,
  RigPoseProfile,
} from '../types/rig';

interface StudioReferenceViewportProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  expr: ExpressionState;
  availableAngles: HeadAngle[];
  referenceAng: HeadAngle;
  onChangeReferenceAng: (nextAng: HeadAngle) => void;
  onSwapWithActive: () => void;
  onClose: () => void;
  zoom: number;
  pan: { x: number; y: number };
  hideHair: boolean;
  hiddenSlots: ReadonlySet<string>;
  clampForAngle: (baseExpr: ExpressionState, targetAng: HeadAngle) => ExpressionState;
  variant: 'side' | 'pip';
  pipExpanded?: boolean;
  onTogglePipExpand?: () => void;
}

/**
 * Read-only synchronized reference viewport for comparing another view
 * (e.g. Frontal while editing 3/4) at the exact live turn/pitch/roll state.
 */
export function StudioReferenceViewport({
  bundle,
  profile,
  expr,
  availableAngles,
  referenceAng,
  onChangeReferenceAng,
  onSwapWithActive,
  onClose,
  zoom,
  pan,
  hideHair,
  hiddenSlots,
  clampForAngle,
  variant,
  pipExpanded = false,
  onTogglePipExpand,
}: StudioReferenceViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const angleAvailable = availableAngles.includes(referenceAng);

  const syncedRefExpr = useMemo<ExpressionState>(() => {
    const safeAng = angleAvailable ? referenceAng : availableAngles[0] || expr.ang;
    return clampForAngle({ ...expr, ang: safeAng, flipX: false }, safeAng);
  }, [expr, referenceAng, angleAvailable, availableAngles, clampForAngle]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !angleAvailable) return;
    paintRigStage(cv, bundle, syncedRefExpr, profile, {
      view: syncedRefExpr.view,
      zoomMultiplier: zoom,
      panX: pan.x,
      panY: pan.y,
      onionSkinZero: false,
      showGizmo: false,
      selectedSlot: undefined,
      armEditTarget: undefined,
      pickingElbowPivot: false,
      hideHair,
      hiddenSlots,
    });
  }, [bundle, syncedRefExpr, profile, zoom, pan, hideHair, hiddenSlots, angleAvailable]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !angleAvailable || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => {
      paintRigStage(cv, bundle, syncedRefExpr, profile, {
        view: syncedRefExpr.view,
        zoomMultiplier: zoom,
        panX: pan.x,
        panY: pan.y,
        onionSkinZero: false,
        showGizmo: false,
        selectedSlot: undefined,
        armEditTarget: undefined,
        pickingElbowPivot: false,
        hideHair,
        hiddenSlots,
      });
    });
    obs.observe(cv);
    return () => obs.disconnect();
  }, [bundle, syncedRefExpr, profile, zoom, pan, hideHair, hiddenSlots, angleAvailable]);

  const selectableAngles = availableAngles.filter((a) => a !== expr.ang);
  const optionsToShow = selectableAngles.length > 0 ? selectableAngles : availableAngles;

  if (variant === 'pip') {
    return (
      <div
        className={`absolute top-2.5 right-2.5 z-20 flex flex-col rounded-lg border border-slate-700/90 bg-[#0F172A]/92 backdrop-blur-sm overflow-hidden transition-[transform,opacity] duration-150 ${
          pipExpanded ? 'w-[208px] h-[252px]' : 'w-[122px] h-[152px]'
        }`}
        aria-label="Vista de referencia sincronizada"
      >
        <div className="shrink-0 flex items-center justify-between gap-1 px-1.5 py-1 border-b border-slate-800 bg-[#141C2B]/90">
          <select
            value={angleAvailable ? referenceAng : optionsToShow[0]}
            onChange={(e) => onChangeReferenceAng(e.target.value as HeadAngle)}
            aria-label="Elegir vista de referencia"
            className="min-w-0 flex-1 bg-transparent text-[10px] font-medium text-slate-200 focus:outline-none cursor-pointer truncate"
          >
            {optionsToShow.map((ang) => (
              <option key={ang} value={ang} className="bg-[#0F172A] text-slate-100">
                {HEAD_ANGLE_LABELS[ang]}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onSwapWithActive}
              title="Intercambiar con la vista editable"
              aria-label="Intercambiar vista de referencia con la activa"
              className="p-1 rounded text-slate-300 hover:text-white hover:bg-slate-700/70 cursor-pointer"
            >
              <ArrowLeftRight className="w-3 h-3" />
            </button>
            {onTogglePipExpand && (
              <button
                type="button"
                onClick={onTogglePipExpand}
                title={pipExpanded ? 'Reducir referencia' : 'Ampliar referencia'}
                aria-label={pipExpanded ? 'Reducir referencia' : 'Ampliar referencia'}
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-slate-700/70 cursor-pointer"
              >
                {pipExpanded ? (
                  <Minimize2 className="w-3 h-3" />
                ) : (
                  <Maximize2 className="w-3 h-3" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title="Cerrar comparador"
              aria-label="Cerrar comparador"
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700/70 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
        <div className="relative flex-1 min-h-0 stage-checker">
          {angleAvailable ? (
            <canvas
              ref={canvasRef}
              className="w-full h-full block pointer-events-none"
            />
          ) : (
            <div className="h-full flex items-center justify-center p-2 text-center text-[10px] text-slate-400">
              Vista no disponible
            </div>
          )}
          <span className="pointer-events-none absolute bottom-1 left-1.5 text-[9px] text-slate-300/90 font-medium">
            Ref
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative flex-1 min-w-0 min-h-0 flex flex-col border-l border-slate-800/90 stage-checker overflow-hidden"
      aria-label="Panel de referencia sincronizada"
    >
      <div className="shrink-0 z-10 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-800/90 bg-[#141C2B]/90">
        <div className="flex items-center gap-2 min-w-0 text-[11px]">
          <span className="text-slate-400 whitespace-nowrap shrink-0">Referencia</span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <select
            value={angleAvailable ? referenceAng : optionsToShow[0]}
            onChange={(e) => onChangeReferenceAng(e.target.value as HeadAngle)}
            aria-label="Elegir vista de referencia"
            className="px-1.5 py-0.5 text-[11px] font-medium rounded border border-slate-700/80 bg-[#0F172A] text-slate-100 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            {optionsToShow.map((ang) => (
              <option key={ang} value={ang}>
                {HEAD_ANGLE_LABELS[ang]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onSwapWithActive}
            title="Pasar a editar esta vista conservando el giro actual"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-700/80 bg-[#0F172A] hover:bg-slate-800 text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeftRight className="w-3 h-3" />
            Intercambiar
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Cerrar comparador"
            aria-label="Cerrar comparador"
            className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0">
        {angleAvailable ? (
          <canvas
            ref={canvasRef}
            className="w-full h-full block pointer-events-none"
          />
        ) : (
          <div className="h-full flex flex-col items-center justify-center gap-2 p-6 text-center text-xs text-slate-400">
            <span>Esta vista no está disponible en el personaje actual.</span>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded border border-slate-700 bg-[#0F172A] text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              Cerrar comparador
            </button>
          </div>
        )}
        <div className="pointer-events-none absolute bottom-2.5 left-3 text-[11px] text-slate-400 font-mono tabular-nums">
          Solo lectura · {HEAD_ANGLE_LABELS[angleAvailable ? referenceAng : optionsToShow[0]]}
        </div>
      </div>
    </div>
  );
}
