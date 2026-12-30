import type { MontageFilterTag } from '../rig/montageModel';

interface LayerLegendStripProps {
  variant: 'studio' | 'psd';
  activeTags?: MontageFilterTag[];
  onToggleTag?: (tag: MontageFilterTag) => void;
  className?: string;
}

const PSD_LEGEND_ITEMS: Array<{
  tag: MontageFilterTag;
  label: string;
  title: string;
  idleCls: string;
  activeCls: string;
}> = [
  {
    tag: 'shared',
    label: 'Shared',
    title: 'Filtrar capas y carpetas de Base Compartida (Shared/)',
    idleCls: 'border-transparent text-cyan-700 dark:text-cyan-300/90 hover:bg-cyan-500/10',
    activeCls: 'border-cyan-600/50 bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 font-medium',
  },
  {
    tag: 'view',
    label: 'Vista',
    title: 'Filtrar capas propias de una vista (View-*)',
    idleCls: 'border-transparent text-md-on-surface hover:bg-md-surface-container',
    activeCls: 'border-md-primary/50 bg-md-secondary-container text-md-on-secondary-container font-medium',
  },
  {
    tag: 'csl',
    label: 'C·S·L',
    title: 'Filtrar piezas y subcanales de acabado Color / Sombra / Línea',
    idleCls: 'border-transparent text-amber-700 dark:text-amber-300/90 hover:bg-amber-500/10',
    activeCls: 'border-amber-600/50 bg-amber-500/15 text-amber-800 dark:text-amber-200 font-medium',
  },
  {
    tag: 'uo',
    label: 'U/O',
    title: 'Filtrar piezas con planos de profundidad Under / Mid / Over',
    idleCls: 'border-transparent text-purple-700 dark:text-purple-300/90 hover:bg-purple-500/10',
    activeCls: 'border-purple-600/50 bg-purple-500/15 text-purple-800 dark:text-purple-200 font-medium',
  },
  {
    tag: 'variant',
    label: 'Var',
    title: 'Filtrar carpetas de variantes (ojos, cejas, bocas, brazos, manos)',
    idleCls: 'border-transparent text-emerald-700 dark:text-emerald-300/90 hover:bg-emerald-500/10',
    activeCls: 'border-emerald-600/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-medium',
  },
  {
    tag: 'shadow',
    label: 'Sombra',
    title: 'Filtrar sombras independientes superpuestas (no C·S·L)',
    idleCls: 'border-transparent text-md-on-surface-variant hover:bg-md-surface-container',
    activeCls: 'border-md-outline bg-md-surface-container text-md-on-surface font-medium',
  },
  {
    tag: 'unused',
    label: 'Desuso',
    title: 'Filtrar capas no conectadas a ninguna pieza ni variante',
    idleCls: 'border-transparent text-amber-700/80 dark:text-amber-400/80 hover:bg-amber-500/10',
    activeCls: 'border-amber-600/50 bg-amber-500/15 text-amber-800 dark:text-amber-200 font-medium',
  },
];

/**
 * Shared compact visual legend between the .PSD layer tree (interactive
 * filters matching row badges) and Studio's Orden Z stack.
 */
export function LayerLegendStrip({
  variant,
  activeTags = [],
  onToggleTag,
  className = '',
}: LayerLegendStripProps) {
  if (variant === 'psd') {
    const activeSet = new Set(activeTags);
    return (
      <div
        className={`flex flex-wrap items-center gap-1 text-[10px] leading-snug ${className}`}
        aria-label="Filtros y leyenda de tipos de capa"
      >
        {PSD_LEGEND_ITEMS.map((item) => {
          const isActive = activeSet.has(item.tag);
          return (
            <button
              key={item.tag}
              type="button"
              disabled={!onToggleTag}
              onClick={() => onToggleTag?.(item.tag)}
              title={item.title}
              aria-pressed={isActive}
              className={`px-1.5 py-0.5 rounded border transition-colors whitespace-nowrap ${
                onToggleTag ? 'cursor-pointer' : 'cursor-default'
              } ${isActive ? item.activeCls : item.idleCls}`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-md-on-surface-variant leading-snug ${className}`}
      aria-label="Leyenda de tipos de capa"
    >
      <span className="text-cyan-700 dark:text-cyan-300/90">Shared</span>
      <span aria-hidden="true" className="text-md-outline">·</span>
      <span className="text-md-on-surface">Vista</span>
      <span aria-hidden="true" className="text-md-outline">·</span>
      <span className="text-amber-700 dark:text-amber-300/90">C·S·L</span>
      <span aria-hidden="true" className="text-md-outline">·</span>
      <span className="text-purple-700 dark:text-purple-300/90">U/O</span>
      <span aria-hidden="true" className="text-md-outline">·</span>
      <span className="text-md-on-surface-variant">Sombra</span>
      <span aria-hidden="true" className="text-md-outline">·</span>
      <span className="text-md-primary">Editada</span>
    </div>
  );
}
