import {
  FileJson,
  Keyboard,
  MoreHorizontal,
  PlayCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface SceneHeaderOverflowMenuProps {
  isDemoActive: boolean;
  hasCustomTranscript: boolean;
  onNewScene: () => void;
  onDiscardScene: () => void;
  onLoadJsonFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onLoadDemo: () => void;
  onOpenShortcuts: () => void;
}

export function SceneHeaderOverflowMenu({
  isDemoActive,
  hasCustomTranscript,
  onNewScene,
  onDiscardScene,
  onLoadJsonFile,
  onLoadDemo,
  onOpenShortcuts,
}: SceneHeaderOverflowMenuProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        title="Más acciones de escena (Nueva, Importar JSON, Demo, Atajos, Descartar)"
        className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-md-outline-variant bg-md-surface-low hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer whitespace-nowrap"
      >
        <MoreHorizontal className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Más</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1.5 w-56 rounded-xl border border-md-outline-variant bg-md-surface-high shadow-2xl z-50 overflow-hidden py-1 text-xs"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onNewScene();
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2 text-md-on-surface hover:bg-md-surface-container cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-md-primary shrink-0" />
            Nueva escena en blanco
          </button>

          <label
            role="menuitem"
            className="w-full px-3 py-2 text-left flex items-center gap-2 text-md-on-surface hover:bg-md-surface-container cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">
              {hasCustomTranscript ? 'Reemplazar JSON' : 'Importar JSON'}
            </span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                setOpen(false);
                onLoadJsonFile(e);
              }}
              className="hidden"
            />
          </label>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onLoadDemo();
            }}
            className={`w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-md-surface-container cursor-pointer ${
              isDemoActive ? 'text-md-primary font-medium' : 'text-md-on-surface'
            }`}
          >
            <PlayCircle className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
            Cargar guion Demo
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpenShortcuts();
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2 text-md-on-surface hover:bg-md-surface-container cursor-pointer"
          >
            <Keyboard className="w-3.5 h-3.5 text-md-on-surface-variant shrink-0" />
            Atajos de teclado
          </button>

          <div className="my-1 border-t border-md-outline-variant" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onDiscardScene();
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2 text-red-700 dark:text-red-300 hover:bg-red-500/12 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            Descartar escena actual
          </button>
        </div>
      )}
    </div>
  );
}
