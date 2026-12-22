interface LayerLegendStripProps {
  variant: 'studio' | 'psd';
  className?: string;
}

/**
 * Shared compact visual legend between the independent .PSD importer tree
 * and Studio's unified Outliner (Anatomía / Orden Z).
 */
export function LayerLegendStrip({ variant, className = '' }: LayerLegendStripProps) {
  return (
    <div
      className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-400 leading-snug ${className}`}
      aria-label="Leyenda de tipos de capa"
    >
      <span className="text-cyan-300/90">Shared/</span>
      <span aria-hidden="true" className="text-slate-600">
        ·
      </span>
      <span className="text-slate-300">
        {variant === 'psd' ? 'View-*' : 'Vista'}
      </span>
      <span aria-hidden="true" className="text-slate-600">
        ·
      </span>
      <span className="text-amber-300/90">
        {variant === 'psd' ? 'C/S/L' : 'Editada'}
      </span>
      {variant === 'studio' && (
        <>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="text-purple-300/90">F/M/B</span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="text-slate-400">Sombra</span>
        </>
      )}
    </div>
  );
}
