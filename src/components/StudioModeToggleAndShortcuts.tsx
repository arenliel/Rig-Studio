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
            Atajos de Estudio y Actuación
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
