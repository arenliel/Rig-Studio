import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Download,
  FileUp,
  GitBranch,
  Layers,
  Plus,
  Save,
  Trash2,
  Upload,
  User,
  Wrench,
} from 'lucide-react';

interface RigStatusPanelProps {
  characterName: string;
  sourceName: string;
  canvasSizeLabel: string;
  alertCount: number;
  savingChar: boolean;
  saveFeedback: string | null;
  error: string | null;
  importWarningsCount: number;
  nestedBrowWarningsCount: number;
  focusAuditSignal?: number;
  onSaveCharacter: () => void;
  onExportPsd: () => void;
  onExportCharacterArchive?: () => void;
  onTriggerNewPsd: () => void;
  onTriggerUploadPsd: () => void;
  onDeleteCharacter?: () => void;
  canDeleteCharacter?: boolean;
  onImportCharacterArchive?: () => void;
  onOpenGuide: () => void;
  warningsBanner?: React.ReactNode;
  summarySection: React.ReactNode;
  inheritanceSection: React.ReactNode;
  auditSection: React.ReactNode;
}

export function RigStatusPanel({
  characterName,
  sourceName,
  canvasSizeLabel,
  alertCount,
  savingChar,
  saveFeedback,
  error,
  importWarningsCount,
  nestedBrowWarningsCount,
  focusAuditSignal = 0,
  onSaveCharacter,
  onExportPsd,
  onExportCharacterArchive,
  onTriggerNewPsd,
  onTriggerUploadPsd,
  onDeleteCharacter,
  canDeleteCharacter = false,
  onImportCharacterArchive,
  onOpenGuide,
  warningsBanner,
  summarySection,
  inheritanceSection,
  auditSection,
}: RigStatusPanelProps) {
  const [auditOpen, setAuditOpen] = useState(focusAuditSignal > 0);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [inheritanceOpen, setInheritanceOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const deleteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (focusAuditSignal > 0) {
      setAuditOpen(true);
    }
  }, [focusAuditSignal]);

  useEffect(() => {
    setConfirmingDelete(false);
    if (deleteTimerRef.current) {
      window.clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }
  }, [characterName, sourceName]);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current) window.clearTimeout(deleteTimerRef.current);
    };
  }, []);

  const totalAlerts = alertCount + importWarningsCount + nestedBrowWarningsCount;

  const handleDeleteClick = () => {
    if (!onDeleteCharacter || !canDeleteCharacter) return;
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      if (deleteTimerRef.current) window.clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = window.setTimeout(() => {
        setConfirmingDelete(false);
      }, 3500);
      return;
    }
    setConfirmingDelete(false);
    if (deleteTimerRef.current) {
      window.clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }
    onDeleteCharacter();
  };

  return (
    <div className="space-y-3">
      {/* Scope 1: Active Character Header + Character-Scoped Actions */}
      <section className="rounded-2xl border border-md-outline-variant/80 bg-md-surface-lowest overflow-hidden">
        <div className="px-3 py-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            {/* Character identity chip containing its name + alert badge right beside it */}
            <div className="min-w-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-md-surface-container border border-md-outline-variant/70 max-w-full">
              <User className="w-3.5 h-3.5 text-md-primary shrink-0" />
              <span className="text-xs font-semibold text-md-on-surface truncate">
                {characterName}
              </span>
              <button
                type="button"
                onClick={() => setAuditOpen(true)}
                title={
                  totalAlerts > 0
                    ? `${totalAlerts} alerta${totalAlerts === 1 ? '' : 's'} de este personaje — abrir Auditoría`
                    : 'Sin alertas en Auditoría'
                }
                className={`inline-flex items-center gap-0.5 font-mono tabular-nums text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 transition-colors cursor-pointer ${
                  totalAlerts > 0
                    ? 'bg-md-warning/20 text-md-warning hover:bg-md-warning/30'
                    : 'bg-md-tertiary-container text-md-on-tertiary-container'
                }`}
              >
                {totalAlerts > 0 && <AlertTriangle className="w-2.5 h-2.5" />}
                <span>{totalAlerts > 0 ? totalAlerts : 'OK'}</span>
              </button>
            </div>
          </div>

          <div className="px-1 flex items-center gap-1.5 text-[10px] font-mono text-md-on-surface-variant truncate">
            <span className="truncate">{sourceName}</span>
            {canvasSizeLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="shrink-0 tabular-nums">{canvasSizeLabel}</span>
              </>
            )}
          </div>
        </div>

        {/* Direct Actions on THIS Character */}
        <div className="px-3 py-2 border-t border-md-outline-variant/60 bg-md-surface-container/45 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={savingChar}
            onClick={onSaveCharacter}
            title="Guardar cambios de este personaje en la biblioteca"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-full bg-md-tertiary-container text-md-on-tertiary-container hover:brightness-95 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingChar ? 'Guardando…' : 'Guardar'}</span>
          </button>

          <button
            type="button"
            onClick={onTriggerUploadPsd}
            title={`Actualizar arte de "${characterName}" desde un .PSD`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-full border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5 text-md-primary" />
            <span>Reemplazar</span>
          </button>

          <button
            type="button"
            onClick={onExportPsd}
            title="Exportar .PSD normalizado de este personaje"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-full border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-md-primary" />
            <span>.PSD</span>
          </button>

          {onExportCharacterArchive && (
            <button
              type="button"
              onClick={onExportCharacterArchive}
              title="Exportar este personaje independiente (.rigchar.zip)"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-full border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface transition-colors cursor-pointer whitespace-nowrap"
            >
              <Archive className="w-3.5 h-3.5 text-md-primary" />
              <span>.zip</span>
            </button>
          )}

          {onDeleteCharacter && (
            <button
              type="button"
              disabled={!canDeleteCharacter}
              onClick={handleDeleteClick}
              title={
                !canDeleteCharacter
                  ? 'Solo se puede borrar un personaje guardado en la biblioteca'
                  : confirmingDelete
                    ? 'Clic de nuevo para confirmar eliminación definitiva'
                    : `Borrar "${characterName}" de la biblioteca`
              }
              className={`ml-auto inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap disabled:opacity-35 disabled:pointer-events-none ${
                confirmingDelete
                  ? 'bg-md-error text-md-on-error'
                  : 'border border-md-outline-variant/80 bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-error-container hover:bg-md-error-container'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {confirmingDelete && <span>¿Borrar?</span>}
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-md-error-container text-md-on-error-container text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {saveFeedback && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-md-tertiary-container text-md-on-tertiary-container text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{saveFeedback}</span>
        </div>
      )}

      {warningsBanner}

      {/* Accordion 1 (Priority): Auditoría y alertas */}
      <section className="rounded-2xl border border-md-outline-variant/80 bg-md-surface-lowest overflow-hidden">
        <button
          type="button"
          onClick={() => setAuditOpen((v) => !v)}
          aria-expanded={auditOpen}
          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-md-surface-container/60 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-md-on-surface">
            <Wrench
              className={`w-3.5 h-3.5 shrink-0 ${
                totalAlerts > 0 ? 'text-md-warning' : 'text-md-primary'
              }`}
            />
            <span>Auditoría y alertas</span>
            <span
              className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-full ${
                totalAlerts > 0
                  ? 'bg-md-warning/15 text-md-warning'
                  : 'bg-md-tertiary-container text-md-on-tertiary-container'
              }`}
            >
              {totalAlerts > 0 ? totalAlerts : 'OK'}
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-md-on-surface-variant shrink-0 transition-transform duration-150 ${
              auditOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
        {auditOpen && (
          <div className="px-3 pb-3 pt-2 border-t border-md-outline-variant/60">
            {auditSection}
          </div>
        )}
      </section>

      {/* Accordion 2: Resumen por vista */}
      <section className="rounded-2xl border border-md-outline-variant/80 bg-md-surface-lowest overflow-hidden">
        <button
          type="button"
          onClick={() => setSummaryOpen((v) => !v)}
          aria-expanded={summaryOpen}
          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-md-surface-container/60 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 text-xs font-medium text-md-on-surface">
            <Layers className="w-3.5 h-3.5 text-md-primary shrink-0" />
            <span>Resumen por vista</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-md-on-surface-variant shrink-0 transition-transform duration-150 ${
              summaryOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
        {summaryOpen && (
          <div className="px-3 pb-3 pt-1 border-t border-md-outline-variant/60">
            {summarySection}
          </div>
        )}
      </section>

      {/* Accordion 3: Herencia por vista */}
      <section className="rounded-2xl border border-md-outline-variant/80 bg-md-surface-lowest overflow-hidden">
        <button
          type="button"
          onClick={() => setInheritanceOpen((v) => !v)}
          aria-expanded={inheritanceOpen}
          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-md-surface-container/60 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 text-xs font-medium text-md-on-surface">
            <GitBranch className="w-3.5 h-3.5 text-md-primary shrink-0" />
            <span>Herencia por vista</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-md-on-surface-variant shrink-0 transition-transform duration-150 ${
              inheritanceOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
        {inheritanceOpen && (
          <div className="px-3 pb-3 pt-2 border-t border-md-outline-variant/60">
            {inheritanceSection}
          </div>
        )}
      </section>

      {/* Scope 2: Library & Global Reference (does not mutate active character) */}
      <section className="p-2.5 rounded-2xl bg-md-surface-container/60 border border-md-outline-variant/50 space-y-2">
        <div className="px-0.5 text-[10px] font-medium uppercase tracking-wider text-md-on-surface-variant">
          Biblioteca y referencia
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onTriggerNewPsd}
            title="Crear un personaje nuevo desde otro .PSD (no modifica el actual)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-full border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-md-primary" />
            <span>Nuevo .PSD</span>
          </button>

          {onImportCharacterArchive && (
            <button
              type="button"
              onClick={onImportCharacterArchive}
              title="Importar personaje guardado (.rigchar.zip)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-full border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-md-primary" />
              <span>Importar (.zip)</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenGuide}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-full border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface-variant hover:text-md-on-surface transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Guía .PSD</span>
          </button>
        </div>
      </section>
    </div>
  );
}
