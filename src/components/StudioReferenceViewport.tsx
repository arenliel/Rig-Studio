import { useEffect, useMemo, useRef } from 'react';
import { ArrowLeftRight, Check, Equal, Maximize2, Minimize2, Ruler, X } from 'lucide-react';
import { HEAD_ANGLE_LABELS } from '../rig/defaultProfiles';
import {
  formatComparisonDelta,
  formatComparisonValue,
  formatShortViewLabel,
} from '../rig/referenceComparison';
import { paintRigStage } from '../rig/renderer';
import { useReferenceCompare } from './ReferenceCompareContext';
import { StudioGuideOverlay, type StudioGuideLine } from './StudioGuideOverlay';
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
  showGuides?: boolean;
  guidesEditable?: boolean;
  guideLines?: StudioGuideLine[];
  onToggleGuides?: () => void;
  onChangeGuideWorldY?: (id: string, nextYWorld: number) => void;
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
  showGuides = false,
  guidesEditable = false,
  guideLines = [],
  onToggleGuides,
  onChangeGuideWorldY,
}: StudioReferenceViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { activeComparison } = useReferenceCompare();
  const angleAvailable = availableAngles.includes(referenceAng);
  const safeAng = angleAvailable ? referenceAng : availableAngles[0] || expr.ang;

  const syncedRefExpr = useMemo<ExpressionState>(() => {
    return clampForAngle({ ...expr, ang: safeAng, flipX: false }, safeAng);
  }, [expr, safeAng, clampForAngle]);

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
  const activeCmp = activeComparison && activeComparison.refAng === safeAng ? activeComparison : null;
  const refFormatted =
    activeCmp && activeCmp.comparable && activeCmp.refDisplayVal !== null
      ? formatComparisonValue(activeCmp.refDisplayVal, activeCmp.unit, activeCmp.decimals)
      : '';
  const curFormatted = activeCmp
    ? formatComparisonValue(activeCmp.currentDisplayVal, activeCmp.unit, activeCmp.decimals)
    : '';
  const deltaFormatted =
    activeCmp && activeCmp.comparable && activeCmp.refDisplayVal !== null
      ? formatComparisonDelta(
          activeCmp.currentDisplayVal,
          activeCmp.refDisplayVal,
          activeCmp.unit,
          activeCmp.decimals
        )
      : '';
  const isMatched = deltaFormatted === 'Igual';

  if (variant === 'pip') {
    return (
      <div
        className={`absolute top-2.5 right-2.5 z-20 flex flex-col rounded-xl border border-md-outline-variant bg-md-surface-low/95 backdrop-blur-sm shadow-lg overflow-hidden transition-[transform,opacity] duration-150 ${
          pipExpanded ? 'w-[216px] h-[260px]' : 'w-[128px] h-[158px]'
        }`}
        aria-label="Vista de referencia sincronizada"
      >
        <div className="shrink-0 flex items-center justify-between gap-1 px-1.5 py-1 border-b border-md-outline-variant bg-md-surface-container/95">
          <select
            value={angleAvailable ? referenceAng : optionsToShow[0]}
            onChange={(e) => onChangeReferenceAng(e.target.value as HeadAngle)}
            aria-label="Elegir vista de referencia"
            className="min-w-0 flex-1 bg-transparent text-[10px] font-medium text-md-on-surface focus:outline-none cursor-pointer truncate"
          >
            {optionsToShow.map((ang) => (
              <option key={ang} value={ang} className="bg-md-surface-high text-md-on-surface">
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
              className="p-1 rounded text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
            >
              <ArrowLeftRight className="w-3 h-3" />
            </button>
            {onTogglePipExpand && (
              <button
                type="button"
                onClick={onTogglePipExpand}
                title={pipExpanded ? 'Reducir referencia' : 'Ampliar referencia'}
                aria-label={pipExpanded ? 'Reducir referencia' : 'Ampliar referencia'}
                className="p-1 rounded text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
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
              className="p-1 rounded text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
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
            <div className="h-full flex items-center justify-center p-2 text-center text-[10px] text-md-on-surface-variant">
              Vista no disponible
            </div>
          )}

          <StudioGuideOverlay
            visible={showGuides}
            guides={guideLines}
            bundle={bundle}
            view={syncedRefExpr.view}
            zoom={zoom}
            pan={pan}
            editable={false}
            compact
          />

          {activeCmp ? (
            <div className="absolute inset-x-0 bottom-0 bg-md-surface-low/96 backdrop-blur-md border-t border-md-outline px-1.5 py-1 text-[10px] text-md-on-surface shadow-sm space-y-0.5">
              {pipExpanded && (
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9px] text-md-on-surface-variant truncate">
                    {activeCmp.label}
                  </span>
                  <span className="text-[9px] font-mono text-md-on-surface-variant shrink-0">
                    {activeCmp.extremeLabel}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-1">
                {activeCmp.comparable ? (
                  <>
                    <span className="font-medium text-amber-700 dark:text-amber-300 font-mono tabular-nums truncate">
                      {formatShortViewLabel(safeAng)}: {refFormatted}
                    </span>
                    <span
                      className={`font-mono tabular-nums shrink-0 text-[9px] ${
                        isMatched
                          ? 'text-emerald-700 dark:text-emerald-300 font-semibold'
                          : 'text-md-on-surface-variant'
                      }`}
                    >
                      {deltaFormatted}
                    </span>
                  </>
                ) : (
                  <span className="text-[9px] text-md-on-surface-variant truncate">
                    {activeCmp.note || `No aplica`}
                  </span>
                )}
              </div>
              {pipExpanded && activeCmp.comparable && activeCmp.onMatch && !isMatched && (
                <button
                  type="button"
                  onClick={activeCmp.onMatch}
                  className="w-full py-0.5 rounded bg-md-primary text-md-on-primary text-[9px] font-medium cursor-pointer hover:brightness-110"
                >
                  Igualar a {HEAD_ANGLE_LABELS[safeAng]}
                </button>
              )}
            </div>
          ) : (
            <span className="pointer-events-none absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded border border-md-outline-variant/85 bg-md-surface-low/92 backdrop-blur-sm text-[9px] text-md-on-surface font-medium shadow-sm">
              Ref · {formatShortViewLabel(safeAng)}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative flex-1 min-w-0 min-h-0 border-l border-md-outline-variant stage-checker overflow-hidden"
      aria-label="Panel de referencia sincronizada"
    >
      {/* Full-height canvas so character vertical height matches the editable stage pixel-for-pixel */}
      {angleAvailable ? (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full block pointer-events-none"
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-xs text-md-on-surface-variant">
          <span>Esta vista no está disponible en el personaje actual.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-md border border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high cursor-pointer"
          >
            Cerrar comparador
          </button>
        </div>
      )}

      <StudioGuideOverlay
        visible={showGuides}
        guides={guideLines}
        bundle={bundle}
        view={syncedRefExpr.view}
        zoom={zoom}
        pan={pan}
        editable={guidesEditable}
        labelSide="right"
        onChangeGuideWorldY={onChangeGuideWorldY}
      />

      {/* Floating header overlay (never shifts the character vertically) */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-md-outline-variant/95 bg-md-surface-low/92 backdrop-blur-md shadow-sm">
        <div className="flex items-center gap-1.5 min-w-0 text-[11px]">
          <span className="text-md-on-surface-variant whitespace-nowrap shrink-0">Referencia</span>
          <span aria-hidden="true" className="text-md-outline">
            ·
          </span>
          <select
            value={angleAvailable ? referenceAng : optionsToShow[0]}
            onChange={(e) => onChangeReferenceAng(e.target.value as HeadAngle)}
            aria-label="Elegir vista de referencia"
            className="px-1.5 py-0.5 text-[11px] font-medium rounded-md border border-md-outline-variant bg-md-surface-lowest text-md-on-surface focus:outline-none focus:border-md-primary cursor-pointer"
          >
            {optionsToShow.map((ang) => (
              <option key={ang} value={ang}>
                {HEAD_ANGLE_LABELS[ang]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleGuides && (
            <button
              type="button"
              onClick={onToggleGuides}
              aria-pressed={showGuides}
              title="Mostrar u ocultar líneas guía horizontales en ambos lienzos"
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showGuides
                  ? 'border-md-primary/50 bg-md-secondary-container text-md-on-secondary-container font-medium'
                  : 'border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface'
              }`}
            >
              <Ruler className="w-3 h-3" />
              Guías
            </button>
          )}
          <button
            type="button"
            onClick={onSwapWithActive}
            title="Pasar a editar esta vista conservando el giro actual"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-md border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeftRight className="w-3 h-3" />
            Intercambiar
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Cerrar comparador"
            aria-label="Cerrar comparador"
            className="p-1 rounded-md text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-start p-2.5">
        {activeCmp ? (
          <div className="pointer-events-auto w-full max-w-[420px] rounded-lg border border-md-outline bg-md-surface-low/95 backdrop-blur-md shadow-lg px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-md-on-surface truncate">
                {activeCmp.label}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-md-surface-container border border-md-outline-variant font-mono text-[10px] text-md-on-surface-variant shrink-0">
                {activeCmp.extremeLabel}
              </span>
            </div>

            {activeCmp.comparable ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-600/40 dark:border-amber-400/40 text-amber-900 dark:text-amber-200 font-medium text-[11px] whitespace-nowrap">
                    <span>{HEAD_ANGLE_LABELS[safeAng]}:</span>
                    <span className="font-mono tabular-nums font-semibold">{refFormatted}</span>
                  </span>
                  <span className="text-[11px] text-md-on-surface-variant font-mono tabular-nums whitespace-nowrap">
                    Actual: <strong className="text-md-on-surface">{curFormatted}</strong>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums whitespace-nowrap ${
                      isMatched
                        ? 'text-emerald-700 dark:text-emerald-300 font-semibold'
                        : 'text-md-on-surface-variant'
                    }`}
                  >
                    {isMatched && <Check className="w-3 h-3" />}
                    {deltaFormatted}
                  </span>
                </div>

                {activeCmp.onMatch && !isMatched && (
                  <button
                    type="button"
                    onClick={activeCmp.onMatch}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-md-primary hover:brightness-110 text-md-on-primary text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                    title={`Igualar este ajuste al valor de ${HEAD_ANGLE_LABELS[safeAng]}`}
                  >
                    <Equal className="w-3 h-3" />
                    Igualar
                  </button>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-md-on-surface-variant">
                {activeCmp.note || `Este parámetro no aplica en ${HEAD_ANGLE_LABELS[safeAng]}.`}
              </div>
            )}

            {activeCmp.comparable && activeCmp.note && (
              <div className="text-[10px] text-amber-800 dark:text-amber-300/90">
                Nota: {activeCmp.note} — verifica el signo visualmente.
              </div>
            )}
          </div>
        ) : (
          <div className="pointer-events-none inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-md-outline-variant/90 bg-md-surface-low/92 backdrop-blur-sm shadow-sm text-[11px] text-md-on-surface font-medium">
            <span className="text-md-on-surface-variant font-normal">Solo lectura</span>
            <span aria-hidden="true" className="text-md-outline">·</span>
            <span className="font-mono">{HEAD_ANGLE_LABELS[safeAng]}</span>
          </div>
        )}
      </div>
    </div>
  );
}

