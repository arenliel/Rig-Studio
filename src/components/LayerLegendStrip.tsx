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
      className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-md-on-surface-variant leading-snug ${className}`}
      aria-label="Leyenda de tipos de capa"
    >
      <span className="text-cyan-700 dark:text-cyan-300/90">Shared/</span>
      <span aria-hidden="true" className="text-md-outline">
        ·
      </span>
      <span className="text-md-on-surface">
        {variant === 'psd' ? 'View-*' : 'Vista'}
      </span>
      <span aria-hidden="true" className="text-md-outline">
        ·
      </span>
      <span className="text-amber-700 dark:text-amber-300/90">
        {variant === 'psd' ? 'C/S/L' : 'Editada'}
      </span>
      {variant === 'psd' && (
        <>
          <span aria-hidden="true" className="text-md-outline">
            ·
          </span>
          <span className="text-md-on-surface-variant" title="Capa no detectada ni asignada en el rig">
            En desuso
          </span>
        </>
      )}
      {variant === 'studio' && (
        <>
          <span aria-hidden="true" className="text-md-outline">
            ·
          </span>
          <span className="text-purple-700 dark:text-purple-300/90">F/M/B</span>
          <span aria-hidden="true" className="text-md-outline">
            ·
          </span>
          <span className="text-md-on-surface-variant">Sombra</span>
        </>
      )}
    </div>
  );
}
