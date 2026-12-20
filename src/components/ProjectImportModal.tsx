import {
  AlertTriangle,
  CopyPlus,
  FileArchive,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  ParsedProjectArchive,
  ProjectImportConflictMode,
} from '../rig/projectArchive';

interface ProjectImportModalProps {
  isOpen: boolean;
  fileName: string;
  parsed: ParsedProjectArchive | null;
  parseError: string | null;
  hasExistingData: boolean;
  currentCharacterName: string | null;
  busy: boolean;
  onConfirm: (mode: ProjectImportConflictMode) => void;
  onClose: () => void;
}

export function ProjectImportModal({
  isOpen,
  fileName,
  parsed,
  parseError,
  hasExistingData,
  currentCharacterName,
  busy,
  onConfirm,
  onClose,
}: ProjectImportModalProps) {
  if (!isOpen) return null;

  const summary = parsed?.summary;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-lg border border-slate-700/90 bg-[#141C2B] text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileArchive className="w-4 h-4 text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-100 truncate">
                Importar archivo de proyecto
              </h2>
              <p className="text-[11px] font-mono text-slate-400 truncate">
                {fileName}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 text-xs">
          {parseError ? (
            <div className="p-3 rounded-md border border-red-500/40 bg-red-500/10 text-red-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-red-100">
                  No se pudo leer el proyecto
                </div>
                <p className="leading-relaxed text-red-200/90">{parseError}</p>
              </div>
            </div>
          ) : summary ? (
            <>
              <div className="rounded-md border border-slate-800 bg-[#0F172A] divide-y divide-slate-800/80">
                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Personaje</span>
                  <span className="font-medium text-slate-100 text-right truncate">
                    {summary.characterName ? (
                      <>
                        {summary.characterName}{' '}
                        <span className="font-mono tabular-nums text-[11px] text-slate-400">
                          ({summary.canvasWidth}×{summary.canvasHeight} · {summary.spriteCount} capas)
                        </span>
                      </>
                    ) : (
                      <span className="text-slate-500">Solo escena (sin sprites)</span>
                    )}
                  </span>
                </div>

                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Escena</span>
                  <span className="font-medium text-slate-100 text-right">
                    {summary.sceneName}{' '}
                    <span className="font-mono tabular-nums text-[11px] text-slate-400">
                      ({summary.durationSec.toFixed(1)}s · {summary.viewBeatCount} vistas ·{' '}
                      {summary.gestureBeatCount} gestos)
                    </span>
                  </span>
                </div>

                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Transcripción</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {summary.hasTranscript
                      ? `${summary.transcriptWordCount} palabras`
                      : 'No incluida'}
                  </span>
                </div>

                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Biblioteca de expresiones</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {summary.libraryCount} total ({summary.customExpressionCount} personalizadas)
                  </span>
                </div>

                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-slate-400">Acciones animadas propias</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {summary.customAnimatedGestureCount > 0
                      ? `${summary.customAnimatedGestureCount} incluida${summary.customAnimatedGestureCount === 1 ? '' : 's'}`
                      : 'Ninguna'}
                  </span>
                </div>

                {(summary.hasBackgroundImage || summary.hasAudio) && (
                  <div className="px-3 py-2 flex items-center justify-between gap-4">
                    <span className="text-slate-400">Medios adjuntos</span>
                    <span className="text-slate-200">
                      {[
                        summary.hasBackgroundImage ? 'Fondo de escena' : null,
                        summary.hasAudio ? 'Pista de audio' : null,
                      ]
                        .filter(Boolean)
                        .join(' + ')}
                    </span>
                  </div>
                )}
              </div>

              {hasExistingData ? (
                <div className="p-3 rounded-md border border-amber-500/35 bg-amber-500/10 text-amber-100 space-y-1.5">
                  <div className="font-semibold text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Ya existen datos cargados en este navegador
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-100/85">
                    Elige si prefieres añadir{' '}
                    <span className="font-semibold text-white">
                      {summary.characterName || 'este proyecto'}
                    </span>{' '}
                    como una copia nueva sin borrar{' '}
                    <span className="font-semibold text-white">
                      {currentCharacterName || 'tu proyecto actual'}
                    </span>
                    , o actualizar/reemplazar los datos actuales.
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Se restaurarán el personaje, la escena, la transcripción y la biblioteca de expresiones en este navegador.
                </p>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-800 bg-[#0F172A]/70 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            Cancelar
          </button>

          {!parseError && parsed && (
            hasExistingData ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onConfirm('update_current')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-amber-500/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {busy ? 'Aplicando…' : 'Actualizar actual'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onConfirm('create_copy')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  {busy ? 'Creando copia…' : 'Crear copia nueva'}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => onConfirm('create_copy')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <CopyPlus className="w-3.5 h-3.5" />
                {busy ? 'Importando…' : 'Importar proyecto'}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
