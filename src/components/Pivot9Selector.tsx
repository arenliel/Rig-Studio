import { PIVOT_LABELS } from '../rig/interpolation';
import type { Pivot9 } from '../types/rig';

const GRID_POINTS: Pivot9[] = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'middle-center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];

interface Pivot9SelectorProps {
  value: Pivot9;
  onChange: (pivot: Pivot9) => void;
}

export function Pivot9Selector({ value, onChange }: Pivot9SelectorProps) {
  return (
    <div className="flex items-center gap-3.5">
      <div
        className="grid grid-cols-3 gap-1.5 p-2 bg-md-surface-low md-elevation-1 rounded-2xl w-[78px] h-[78px] shrink-0"
        role="radiogroup"
        aria-label="Punto de pivote de 9 cuadrantes"
      >
        {GRID_POINTS.map((pt) => {
          const active = value === pt;
          return (
            <button
              key={pt}
              type="button"
              onClick={() => onChange(pt)}
              title={PIVOT_LABELS[pt]}
              aria-label={PIVOT_LABELS[pt]}
              aria-checked={active}
              role="radio"
              className={`flex items-center justify-center rounded-md transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-md-primary ${
                active
                  ? 'bg-md-primary text-md-on-primary'
                  : 'bg-md-surface-high hover:bg-md-secondary-container text-md-on-surface-variant'
              }`}
            >
              <span
                className={`block rounded-full ${
                  active ? 'w-2 h-2 bg-md-on-primary' : 'w-1.5 h-1.5 bg-md-outline'
                }`}
              />
            </button>
          );
        })}
      </div>
      <div className="min-w-0">
        <div className="text-xs font-medium text-md-on-surface">{PIVOT_LABELS[value]}</div>
        <p className="text-[11px] text-md-on-surface-variant leading-snug mt-1">
          Ancla fija al escalar o rotar la capa.
        </p>
      </div>
    </div>
  );
}
