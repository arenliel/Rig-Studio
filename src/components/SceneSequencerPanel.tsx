import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Film,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import {
  getTotalSequenceDurationSec,
  type SceneSequenceEntry,
} from '../rig/sceneSequencer';

interface SceneSequencerPanelProps {
  isOpen: boolean;
  onClose: () => void;
  entries: SceneSequenceEntry[];
  activeSceneId: string;
  isExporting: boolean;
  onSelectScene: (id: string) => void;
  onAddScene: () => void;
  onDuplicateScene: (id: string) => void;
  onRenameScene: (id: string, name: string) => void;
  onMoveScene: (id: string, dir: -1 | 1) => void;
  onDeleteScene: (id: string) => void;
  onExportStitched: () => void;
}

export const SceneSequencerPanel: React.FC<SceneSequencerPanelProps> = ({
  isOpen,
  onClose,
  entries,
  activeSceneId,
  isExporting,
  onSelectScene,
  onAddScene,
  onDuplicateScene,
  onRenameScene,
  onMoveScene,
  onDeleteScene,
  onExportStitched,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  if (!isOpen) return null;

  const totalSec = getTotalSequenceDurationSec(entries);

  const commitRename = (id: string) => {
    if (draftName.trim()) {
      onRenameScene(id, draftName.trim());
    }
    setEditingId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-xl border border-md-outline-variant bg-md-surface shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-md-outline-variant bg-md-surface-low flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-md-on-surface flex items-center gap-1.5">
              <Film className="w-4 h-4 text-md-primary" />
              <span>Secuenciador de Escenas</span>
            </h3>
            <p className="text-[11px] text-md-on-surface-variant">
              Cada <strong>Escena</strong> es una unidad completa con su propio fondo, audio y duración.
              Dentro de cada escena diriges sus <strong>Planos</strong> y <strong>Líneas / Actuaciones</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-md-outline-variant hover:bg-md-surface-container text-md-on-surface cursor-pointer"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-2 flex-1">
          {entries.map((entry, idx) => {
            const isActive = entry.id === activeSceneId;
            const isEditing = editingId === entry.id;
            return (
              <div
                key={entry.id}
                className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 transition-colors ${
                  isActive
                    ? 'border-md-primary bg-md-secondary-container/40'
                    : 'border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container/40'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="w-6 h-6 rounded bg-md-surface-container text-[11px] font-mono font-semibold text-md-on-surface flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <input
                        autoFocus
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        onBlur={() => commitRename(entry.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename(entry.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="w-full px-2 py-0.5 text-xs rounded border border-md-primary bg-md-surface text-md-on-surface focus:outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectScene(entry.id)}
                        onDoubleClick={() => {
                          setEditingId(entry.id);
                          setDraftName(entry.scene.name);
                        }}
                        className="text-left block w-full cursor-pointer"
                        title="Clic para abrir · Doble clic para renombrar"
                      >
                        <div className="text-xs font-medium text-md-on-surface truncate">
                          {entry.scene.name}
                          {isActive && (
                            <span className="ml-1.5 text-[10px] text-md-primary font-semibold">
                              (Activa)
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-md-on-surface-variant font-mono">
                          {entry.scene.durationSec.toFixed(1)}s · {entry.scene.viewBeats.length} planos ·{' '}
                          {entry.scene.gestureBeats.length} líneas
                          {entry.scene.audioName ? ` · 🎵` : ''}
                        </div>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveScene(entry.id, -1)}
                    className="p-1 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface disabled:opacity-35 cursor-pointer"
                    title="Mover arriba"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === entries.length - 1}
                    onClick={() => onMoveScene(entry.id, 1)}
                    className="p-1 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface disabled:opacity-35 cursor-pointer"
                    title="Mover abajo"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateScene(entry.id)}
                    className="p-1 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
                    title="Duplicar escena"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={entries.length <= 1}
                    onClick={() => onDeleteScene(entry.id)}
                    className="p-1 rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 disabled:opacity-35 cursor-pointer"
                    title="Eliminar escena"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-4 py-3 border-t border-md-outline-variant bg-md-surface-low flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onAddScene}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nueva Escena</span>
            </button>
            <span className="text-[11px] font-mono text-md-on-surface-variant">
              {entries.length} esc · {totalSec.toFixed(1)}s
            </span>
          </div>

          <button
            type="button"
            disabled={isExporting || entries.length === 0}
            onClick={onExportStitched}
            className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar unida (WebM)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
