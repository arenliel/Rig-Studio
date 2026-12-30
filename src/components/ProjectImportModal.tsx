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
    <div className="fixed inset-0 z-50 bg-md-scrim backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-md-outline-variant bg-md-surface-high text-md-on-surface shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-md-outline-variant bg-md-surface-container flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileArchive className="w-4 h-4 text-md-primary shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-md-on-surface truncate">
                Importar archivo de proyecto
              </h2>
              <p className="text-[11px] font-mono text-md-on-surface-variant truncate">
                {fileName}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-1 rounded-lg text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-highest disabled:opacity-40 cursor-pointer"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 text-xs">
          {parseError ? (
            <div className="p-3 rounded-lg border border-red-600/35 dark:border-red-500/40 bg-red-500/12 text-red-800 dark:text-red-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-red-900 dark:text-red-100">
                  No se pudo leer el proyecto
                </div>
                <p className="leading-relaxed opacity-90">{parseError}</p>
              </div>
            </div>
          ) : summary ? (
            <>
              <div className="rounded-xl border border-md-outline-variant bg-md-surface-lowest divide-y divide-md-outline-variant/70">
                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-md-on-surface-variant">
                    {summary.characterCount > 1 ? 'Personajes' : 'Personaje'}
                  </span>
                  <span className="font-medium text-md-on-surface text-right truncate">
                    {summary.characterCount > 1 ? (
                      <>
                        {summary.characterCount} ({summary.characterNames.join(', ')}){' '}
                        <span className="font-mono tabular-nums text-[11px] text-md-on-surface-variant">
                          · {summary.spriteCount} capas totales
                        </span>
                      </>
                    ) : summary.characterName ? (
                      <>
                        {summary.characterName}{' '}
                        <span className="font-mono tabular-nums text-[11px] text-md-on-surface-variant">
                          ({summary.canvasWidth}×{summary.canvasHeight} · {summary.spriteCount} capas)
                        </span>
                      </>
                    ) : (
                      <span className="text-md-on-surface-variant">Solo escena (sin sprites)</span>
                    )}
                  </span>
                </div>

                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-md-on-surface-variant">Escena</span>
                  <span className="font-medium text-md-on-surface text-right">
                    {summary.sceneName}{' '}
                    <span className="font-mono tabular-nums text-[11px] text-md-on-surface-variant">
                      ({summary.durationSec.toFixed(1)}s · {summary.viewBeatCount} vistas ·{' '}
                      {summary.gestureBeatCount} gestos)
                    </span>
                  </span>
                </div>

                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-md-on-surface-variant">Transcripción</span>
                  <span className="font-mono tabular-nums text-md-on-surface">
                    {summary.hasTranscript
                      ? `${summary.transcriptWordCount} palabras`
                      : 'No incluida'}
                  </span>
                </div>

                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-md-on-surface-variant">Biblioteca de expresiones</span>
                  <span className="font-mono tabular-nums text-md-on-surface">
                    {summary.libraryCount} total ({summary.customExpressionCount} personalizadas)
                  </span>
                </div>

                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-md-on-surface-variant">Acciones animadas propias</span>
                  <span className="font-mono tabular-nums text-md-on-surface">
                    {summary.customAnimatedGestureCount > 0
                      ? `${summary.customAnimatedGestureCount} incluida${summary.customAnimatedGestureCount === 1 ? '' : 's'}`
                      : 'Ninguna'}
                  </span>
                </div>

                {summary.hasCustomGuides && (
                  <div className="px-3 py-2 flex items-center justify-between gap-4">
                    <span className="text-md-on-surface-variant">Guías de proporción</span>
                    <span className="text-md-on-surface">Personalizadas incluidas</span>
                  </div>
                )}

                {(summary.hasBackgroundImage || summary.hasAudio) && (
                  <div className="px-3 py-2 flex items-center justify-between gap-4">
                    <span className="text-md-on-surface-variant">Medios adjuntos</span>
                    <span className="text-md-on-surface">
                      {[
                        summary.hasBackgroundImage ? 'Fondo de escena' : null,
                        summary.hasAudio ? 'Pista de audio' : null,
                      ]
                        .filter(Boolean)
                        .join(' + ')}
                    </span>
                  </div>
                )}

                {summary.audioOmittedReason && (
                  <div className="px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/10">
                    {summary.audioOmittedReason}
                  </div>
                )}
              </div>

              {hasExistingData ? (
                <div className="p-3 rounded-lg border border-amber-600/35 dark:border-amber-500/35 bg-amber-500/12 text-amber-900 dark:text-amber-100 space-y-1.5">
                  <div className="font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Ya existen datos cargados en este navegador
                  </div>
                  <p className="text-[11px] leading-relaxed opacity-90">
                    Elige si prefieres añadir{' '}
                    <span className="font-semibold">
                      {summary.characterName || 'este proyecto'}
                    </span>{' '}
                    como una copia nueva sin borrar{' '}
                    <span className="font-semibold">
                      {currentCharacterName || 'tu proyecto actual'}
                    </span>
                    , o actualizar/reemplazar los datos actuales.
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-md-on-surface-variant leading-relaxed">
                  Se restaurarán el personaje, la escena, la transcripción y la biblioteca de expresiones en este navegador.
                </p>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-md-outline-variant bg-md-surface-container flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-md-outline-variant text-md-on-surface-variant hover:bg-md-surface-highest disabled:opacity-40 cursor-pointer"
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-600/45 dark:border-amber-500/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {busy ? 'Aplicando…' : 'Actualizar actual'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onConfirm('create_copy')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary disabled:opacity-40 cursor-pointer whitespace-nowrap"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary disabled:opacity-40 cursor-pointer whitespace-nowrap"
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
