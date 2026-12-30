import {
  AlertTriangle,
  RefreshCw,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  CharacterImportConflictMode,
  ParsedCharacterArchive,
} from '../rig/projectArchive';

interface CharacterImportModalProps {
  isOpen: boolean;
  fileName: string;
  parsed: ParsedCharacterArchive | null;
  parseError: string | null;
  hasActiveCharacter: boolean;
  currentCharacterName: string | null;
  busy: boolean;
  onConfirm: (mode: CharacterImportConflictMode) => void;
  onClose: () => void;
}

export function CharacterImportModal({
  isOpen,
  fileName,
  parsed,
  parseError,
  hasActiveCharacter,
  currentCharacterName,
  busy,
  onConfirm,
  onClose,
}: CharacterImportModalProps) {
  if (!isOpen) return null;

  const summary = parsed?.summary;

  return (
    <div className="fixed inset-0 z-50 bg-md-scrim backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-md-outline-variant bg-md-surface-high text-md-on-surface shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-md-outline-variant bg-md-surface-container flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-md-primary shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-md-on-surface truncate">
                Importar personaje independiente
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
                  No se pudo leer el personaje
                </div>
                <p className="leading-relaxed opacity-90">{parseError}</p>
              </div>
            </div>
          ) : summary ? (
            <>
              <div className="rounded-xl border border-md-outline-variant bg-md-surface-lowest divide-y divide-md-outline-variant/70">
                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-md-on-surface-variant">Personaje</span>
                  <span className="font-medium text-md-on-surface text-right truncate">
                    {summary.characterName}
                  </span>
                </div>

                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-md-on-surface-variant">Dimensiones</span>
                  <span className="font-mono tabular-nums text-md-on-surface">
                    {summary.canvasWidth}×{summary.canvasHeight} px
                  </span>
                </div>

                <div className="px-3 py-2 flex items-center justify-between gap-4">
                  <span className="text-md-on-surface-variant">Capas incluidas</span>
                  <span className="font-mono tabular-nums text-md-on-surface">
                    {summary.spriteCount}
                  </span>
                </div>

                {summary.hasCustomGuides && (
                  <div className="px-3 py-2 flex items-center justify-between gap-4">
                    <span className="text-md-on-surface-variant">Guías de proporción</span>
                    <span className="text-md-on-surface">Personalizadas incluidas</span>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-md-on-surface-variant leading-relaxed">
                La escena actual, el audio, el fondo y la biblioteca de expresiones no se modificarán.
                {hasActiveCharacter && currentCharacterName
                  ? ` Puedes añadir "${summary.characterName}" a la biblioteca o reemplazar a "${currentCharacterName}".`
                  : ''}
              </p>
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
            hasActiveCharacter ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onConfirm('replace_active')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-600/45 dark:border-amber-500/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {busy ? 'Reemplazando…' : 'Reemplazar activo'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onConfirm('add_new')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {busy ? 'Agregando…' : 'Agregar nuevo'}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => onConfirm('add_new')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {busy ? 'Importando…' : 'Importar personaje'}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
