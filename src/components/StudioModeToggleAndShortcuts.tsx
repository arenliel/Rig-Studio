import { Keyboard, X } from 'lucide-react';

interface StudioShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const STUDIO_SHORTCUTS: Array<[string, string]> = [
  ['Ctrl / Cmd + Z', 'Deshacer último ajuste'],
  ['Ctrl / Cmd + Shift + Z', 'Rehacer ajuste'],
  ['Arrastrar en lienzo (Estudio)', 'Mover pieza en Pose Clave o desplazar cámara (barra / rueda)'],
  ['Rueda / pellizco', 'Zoom suave en el lienzo'],
  ['Estudio', 'Poses clave ±1, capas, orden Z, pivotes y movimiento del muñeco'],
  ['Actuación', 'Expresiones, posturas, variantes e IA para preparar poses de escenas'],
];

export function StudioShortcutsModal({ isOpen, onClose }: StudioShortcutsModalProps) {
  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-md-scrim backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-[28px] bg-md-surface-high md-elevation-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-md-outline-variant/60 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-base font-medium text-md-on-surface">
            <Keyboard className="w-4 h-4 text-md-primary" />
            Atajos de Estudio y Actuación
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 flex items-center justify-center rounded-full text-md-on-surface-variant hover:bg-md-surface-container cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-3 divide-y divide-md-outline-variant/60 text-xs">
          {STUDIO_SHORTCUTS.map(([keys, desc]) => (
            <div key={keys} className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-md-on-surface-variant">{desc}</span>
              <kbd className="px-2.5 py-0.5 rounded-full border border-md-outline-variant/70 bg-md-surface-low font-mono text-[11px] text-md-on-surface shrink-0">
                {keys}
              </kbd>
            </div>
          ))}
        </div>
        <div className="px-6 py-4 border-t border-md-outline-variant/60 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-medium rounded-full bg-md-primary text-md-on-primary md-state-layer hover:brightness-110 cursor-pointer transition-all"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
