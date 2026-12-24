import { Keyboard, SlidersHorizontal, Sparkles, X } from 'lucide-react';

export type StudioWorkMode = 'acting' | 'rigging';

export const STUDIO_WORK_MODE_STORAGE_KEY = 'aren-rig-studio-work-mode-v1';

export function loadStudioWorkMode(): StudioWorkMode {
  try {
    const v = localStorage.getItem(STUDIO_WORK_MODE_STORAGE_KEY);
    return v === 'rigging' ? 'rigging' : 'acting';
  } catch {
    return 'acting';
  }
}

export function saveStudioWorkMode(mode: StudioWorkMode): void {
  try {
    localStorage.setItem(STUDIO_WORK_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage quota errors
  }
}

interface StudioModeToggleProps {
  mode: StudioWorkMode;
  onChange: (mode: StudioWorkMode) => void;
  compact?: boolean;
}

export function StudioModeToggle({ mode, onChange, compact = false }: StudioModeToggleProps) {
  return (
    <div
      role="group"
      aria-label="Modo de trabajo en Estudio"
      className={`inline-flex items-center p-0.5 rounded-lg border border-md-outline-variant bg-md-surface-lowest ${
        compact ? 'text-[10px]' : 'text-[11px]'
      }`}
    >
      <button
        type="button"
        onClick={() => onChange('acting')}
        aria-pressed={mode === 'acting'}
        title="Modo Actuación: vista limpia para poses, expresiones y dirección rápida"
        className={`inline-flex items-center gap-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-2 py-1' : 'px-2.5 py-1'
        } ${
          mode === 'acting'
            ? 'bg-md-secondary-container text-md-on-secondary-container'
            : 'text-md-on-surface-variant hover:text-md-on-surface'
        }`}
      >
        <Sparkles className="w-3 h-3 shrink-0" />
        <span>Actuación</span>
      </button>
      <button
        type="button"
        onClick={() => onChange('rigging')}
        aria-pressed={mode === 'rigging'}
        title="Modo Rigging: muestra poses clave, calibración, pivotes y ajustes técnicos"
        className={`inline-flex items-center gap-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-2 py-1' : 'px-2.5 py-1'
        } ${
          mode === 'rigging'
            ? 'bg-md-primary text-md-on-primary'
            : 'text-md-on-surface-variant hover:text-md-on-surface'
        }`}
      >
        <SlidersHorizontal className="w-3 h-3 shrink-0" />
        <span>Rigging</span>
      </button>
    </div>
  );
}

interface StudioShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const STUDIO_SHORTCUTS: Array<[string, string]> = [
  ['Ctrl / Cmd + Z', 'Deshacer último ajuste de pose'],
  ['Ctrl / Cmd + Shift + Z', 'Rehacer ajuste de pose'],
  ['Arrastrar en lienzo', 'Mover pieza o desplazar cámara (con barra espaciadora / rueda)'],
  ['Rueda / pellizco', 'Zoom suave en el lienzo'],
  ['Modo Actuación', 'Oculta parámetros técnicos para trabajar rápido'],
  ['Modo Rigging', 'Muestra poses clave, pivotes y calibración completa'],
];

export function StudioShortcutsModal({ isOpen, onClose }: StudioShortcutsModalProps) {
  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-2xl border border-md-outline-variant bg-md-surface-high shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-md-outline-variant flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-md-on-surface">
            <Keyboard className="w-4 h-4 text-md-primary" />
            Atajos y modos de Estudio
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1 rounded-md text-md-on-surface-variant hover:bg-md-surface-container cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 divide-y divide-md-outline-variant/60 text-xs">
          {STUDIO_SHORTCUTS.map(([keys, desc]) => (
            <div key={keys} className="py-2 flex items-center justify-between gap-3">
              <span className="text-md-on-surface-variant">{desc}</span>
              <kbd className="px-2 py-0.5 rounded border border-md-outline-variant bg-md-surface-lowest font-mono text-[10px] text-md-on-surface shrink-0">
                {keys}
              </kbd>
            </div>
          ))}
        </div>
        <div className="px-4 py-2.5 border-t border-md-outline-variant flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-md-primary text-md-on-primary cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
