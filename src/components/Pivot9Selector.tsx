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
    <div className="flex items-center gap-3">
      <div
        className="grid grid-cols-3 gap-1 p-1.5 bg-[#0F172A] border border-slate-700/60 rounded-md w-[74px] h-[74px] shrink-0"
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
              className={`flex items-center justify-center rounded-[3px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500 ${
                active
                  ? 'bg-blue-500 text-white'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-400'
              }`}
            >
              <span
                className={`block rounded-full ${
                  active ? 'w-2 h-2 bg-white' : 'w-1.5 h-1.5 bg-slate-500'
                }`}
              />
            </button>
          );
        })}
      </div>
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-200">{PIVOT_LABELS[value]}</div>
        <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">{value}</div>
        <p className="text-[11px] text-slate-500 leading-snug mt-1">
          Ancla fija al encoger o ensanchar (idéntico al selector 3×3 de Photoshop).
        </p>
      </div>
    </div>
  );
}
