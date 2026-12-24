import { useEffect, useRef, useState } from 'react';
import { GripHorizontal } from 'lucide-react';
import { getViewportTransform } from '../rig/renderer';
import type { CameraViewId, RigAssetBundle } from '../types/rig';

export interface StudioGuideLine {
  id: 'crown' | 'eyes' | 'chin' | 'shoulders' | 'hip' | 'base' | string;
  label: string;
  /** Exact Y coordinate in rig world space (anchored to real rendered layer bounds) */
  yWorld: number;
  color: 'amber' | 'cyan' | 'rose' | 'slate' | 'emerald' | 'violet';
  isCustom?: boolean;
}

export function getGuideLineColor(id: string): StudioGuideLine['color'] {
  switch (id) {
    case 'crown':
      return 'amber';
    case 'eyes':
      return 'cyan';
    case 'chin':
      return 'rose';
    case 'shoulders':
      return 'slate';
    case 'hip':
      return 'violet';
    case 'base':
      return 'emerald';
    default:
      return 'cyan';
  }
}

const COLOR_STYLES: Record<
  StudioGuideLine['color'],
  { line: string; tag: string; handle: string }
> = {
  amber: {
    line: 'border-amber-500/85 dark:border-amber-400/80',
    tag: 'border-amber-600/45 text-amber-950 dark:text-amber-100',
    handle: 'bg-amber-600/95 text-white border-amber-700/70',
  },
  cyan: {
    line: 'border-cyan-500/85 dark:border-cyan-400/80',
    tag: 'border-cyan-600/45 text-cyan-950 dark:text-cyan-100',
    handle: 'bg-cyan-600/95 text-white border-cyan-700/70',
  },
  rose: {
    line: 'border-rose-500/85 dark:border-rose-400/80',
    tag: 'border-rose-600/45 text-rose-950 dark:text-rose-100',
    handle: 'bg-rose-600/95 text-white border-rose-700/70',
  },
  slate: {
    line: 'border-slate-500/80 dark:border-slate-300/75',
    tag: 'border-slate-600/45 text-slate-900 dark:text-slate-100',
    handle: 'bg-slate-600/95 text-white border-slate-700/70',
  },
  violet: {
    line: 'border-violet-500/80 dark:border-violet-400/75',
    tag: 'border-violet-600/45 text-violet-950 dark:text-violet-100',
    handle: 'bg-violet-600/95 text-white border-violet-700/70',
  },
  emerald: {
    line: 'border-emerald-500/80 dark:border-emerald-400/75',
    tag: 'border-emerald-600/45 text-emerald-950 dark:text-emerald-100',
    handle: 'bg-emerald-600/95 text-white border-emerald-700/70',
  },
};

interface StudioGuideOverlayProps {
  visible: boolean;
  guides: StudioGuideLine[];
  bundle: RigAssetBundle;
  view: CameraViewId;
  zoom: number;
  pan: { x: number; y: number };
  editable?: boolean;
  labelSide?: 'left' | 'right';
  compact?: boolean;
  onChangeGuideWorldY?: (id: string, nextYWorld: number) => void;
}

/**
 * World-space model-sheet alignment guides projected through the exact same
 * `getViewportTransform` matrix as `paintRigStage`, so lines remain locked to
 * real character layer boundaries (`crown`, `eyes`, `chin`, `shoulders`, `hip`, `base`)
 * regardless of zoom, pan, or viewport resizing.
 */
export function StudioGuideOverlay({
  visible,
  guides,
  bundle,
  view,
  zoom,
  pan,
  editable = false,
  labelSide = 'left',
  compact = false,
  onChangeGuideWorldY,
}: StudioGuideOverlayProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    if (!visible) return;
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);

  if (!visible) return null;

  const vt =
    size.w > 0 && size.h > 0
      ? getViewportTransform(size.w, size.h, view, zoom, pan.x, pan.y, bundle)
      : null;

  const startDrag = (id: string, e: React.PointerEvent<HTMLButtonElement>) => {
    if (!editable || !onChangeGuideWorldY || !rootRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    const updateFromClientY = (clientY: number) => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const curVt = getViewportTransform(
        rect.width,
        rect.height,
        view,
        zoom,
        pan.x,
        pan.y,
        bundle
      );
      if (Math.abs(curVt.scale) < 1e-5) return;
      const yWorld = (clientY - rect.top - curVt.offsetY) / curVt.scale;
      onChangeGuideWorldY(id, Number(yWorld.toFixed(1)));
    };

    const onMove = (ev: PointerEvent) => updateFromClientY(ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {vt &&
        guides.map((line) => {
          const screenY = vt.offsetY + line.yWorld * vt.scale;
          if (!Number.isFinite(screenY) || screenY < -20 || screenY > size.h + 20) {
            return null;
          }
          const st = COLOR_STYLES[line.color];
          return (
            <div
              key={line.id}
              style={{ top: `${screenY}px` }}
              className={`absolute inset-x-0 -translate-y-px border-t border-dashed ${st.line}`}
            >
              {!compact &&
                (editable && onChangeGuideWorldY ? (
                  <button
                    type="button"
                    onPointerDown={(e) => startDrag(line.id, e)}
                    title={`Arrastrar línea guía «${line.label}» (anclada al personaje)`}
                    className={`pointer-events-auto absolute top-0 -translate-y-1/2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-medium leading-none shadow-sm cursor-ns-resize touch-none select-none ${
                      labelSide === 'right' ? 'right-2' : 'left-2'
                    } ${st.handle}`}
                  >
                    <GripHorizontal className="w-2.5 h-2.5 opacity-90" />
                    <span>{line.label}</span>
                    <span className="font-mono tabular-nums opacity-85">
                      {Math.round(line.yWorld)}px
                    </span>
                  </button>
                ) : (
                  <span
                    className={`absolute top-0 -translate-y-1/2 px-1.5 py-0.5 rounded border backdrop-blur-sm text-[9px] font-medium leading-none shadow-xs bg-md-surface-low/92 ${
                      labelSide === 'right' ? 'right-1.5' : 'left-1.5'
                    } ${st.tag}`}
                  >
                    {line.label}
                    {line.isCustom ? ' *' : ''}
                  </span>
                ))}
            </div>
          );
        })}
    </div>
  );
}
