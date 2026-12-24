import { Check, Lock, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  computeSceneProposalDiff,
  type DiffEntry,
  type DiffStatus,
  type SceneProposalSelection,
  type SceneTrackLocks,
  type SceneTracksSnapshot,
} from '../rig/sceneLocksAndEasing';

interface SceneAiDiffModalProps {
  isOpen: boolean;
  sourceLabel: string;
  summary: string;
  current: SceneTracksSnapshot;
  proposed: SceneTracksSnapshot;
  locks: SceneTrackLocks;
  validatorWarningsCount?: number;
  validatorErrorsCount?: number;
  onApply: (selection: SceneProposalSelection) => void;
  onDiscard: () => void;
}

const STATUS_META: Record<DiffStatus, { label: string; badgeClass: string }> = {
  added: {
    label: 'Nuevo',
    badgeClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
  },
  modified: {
    label: 'Cambio',
    badgeClass: 'bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-500/35',
  },
  removed: {
    label: 'Quitar',
    badgeClass: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
  },
  locked: {
    label: 'Protegido',
    badgeClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35',
  },
};

function DiffTrackSection({
  title,
  subtitle,
  trackLocked,
  accepted,
  onToggleTrack,
  entries,
  excludedIds,
  onToggleEntry,
}: {
  title: string;
  subtitle: string;
  trackLocked: boolean;
  accepted: boolean;
  onToggleTrack: () => void;
  entries: DiffEntry[];
  excludedIds: Set<string>;
  onToggleEntry: (id: string) => void;
}) {
  return (
    <div className="rounded-lg border border-md-outline-variant bg-md-surface-lowest overflow-hidden">
      <div className="px-3 py-2 bg-md-surface-low border-b border-md-outline-variant flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 cursor-pointer min-w-0">
          {trackLocked ? (
            <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          ) : (
            <input
              type="checkbox"
              checked={accepted}
              onChange={onToggleTrack}
              className="accent-md-primary shrink-0"
            />
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium text-md-on-surface truncate">{title}</div>
            <div className="text-[10px] text-md-on-surface-variant truncate">{subtitle}</div>
          </div>
        </label>
        <span className="text-[10px] font-mono text-md-on-surface-variant shrink-0">
          {trackLocked ? 'Bloqueada' : `${entries.length} cambio(s)`}
        </span>
      </div>

      {entries.length === 0 ? (
        <div className="px-3 py-2 text-[11px] text-md-on-surface-variant">
          Sin diferencias respecto a la escena actual.
        </div>
      ) : (
        <div className="max-h-40 overflow-y-auto divide-y divide-md-outline-variant/60">
          {entries.map((entry) => {
            const meta = STATUS_META[entry.status];
            const isSelectable =
              !trackLocked && accepted && (entry.status === 'added' || entry.status === 'modified');
            const isChecked = isSelectable && !excludedIds.has(entry.id);
            return (
              <div
                key={`${entry.status}_${entry.id}`}
                className={`px-3 py-1.5 flex items-start justify-between gap-2 text-[11px] ${
                  entry.status === 'locked'
                    ? 'bg-amber-500/5'
                    : !isChecked && isSelectable
                      ? 'opacity-50'
                      : ''
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {isSelectable ? (
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => onToggleEntry(entry.id)}
                      className="mt-0.5 accent-md-primary shrink-0"
                    />
                  ) : entry.status === 'locked' ? (
                    <Lock className="w-3 h-3 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  ) : (
                    <span className="w-3 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-md-on-surface font-medium truncate">{entry.label}</div>
                    <div className="text-[10px] text-md-on-surface-variant truncate">
                      {entry.detail}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-mono text-[10px] text-md-on-surface-variant tabular-nums">
                    {entry.timeRange}
                  </span>
                  <span className={`px-1.5 py-0.5 text-[9px] font-medium rounded border ${meta.badgeClass}`}>
                    {meta.label}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export const SceneAiDiffModal: React.FC<SceneAiDiffModalProps> = ({
  isOpen,
  sourceLabel,
  summary,
  current,
  proposed,
  locks,
  validatorWarningsCount = 0,
  validatorErrorsCount = 0,
  onApply,
  onDiscard,
}) => {
  const [acceptViews, setAcceptViews] = useState(!locks.views);
  const [acceptGestures, setAcceptGestures] = useState(!locks.gestures);
  const [acceptAccents, setAcceptAccents] = useState(!locks.accents);
  const [excludedViewIds, setExcludedViewIds] = useState<Set<string>>(() => new Set());
  const [excludedGestureIds, setExcludedGestureIds] = useState<Set<string>>(() => new Set());
  const [excludedAccentIds, setExcludedAccentIds] = useState<Set<string>>(() => new Set());

  const diff = useMemo(
    () => computeSceneProposalDiff(current, proposed, locks),
    [current, proposed, locks]
  );

  if (!isOpen) return null;

  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const c = diff.counts;
  const anyTrackAccepted =
    (!locks.views && acceptViews) ||
    (!locks.gestures && acceptGestures) ||
    (!locks.accents && acceptAccents);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs"
      onClick={onDiscard}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-md-outline-variant bg-md-surface shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-md-outline-variant flex items-start justify-between gap-3 bg-md-surface-low">
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-sm font-semibold text-md-on-surface truncate">
              Revisar cambios antes de aplicar · {sourceLabel}
            </h3>
            <p className="text-[11px] text-md-on-surface-variant line-clamp-2">{summary}</p>
          </div>
          <button
            type="button"
            onClick={onDiscard}
            className="p-1.5 rounded-lg border border-md-outline-variant hover:bg-md-surface-container text-md-on-surface cursor-pointer shrink-0"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2 bg-md-surface-container/40 border-b border-md-outline-variant flex flex-wrap items-center gap-2 text-[10px] font-mono">
          <span className="text-emerald-700 dark:text-emerald-300">
            +{c.viewsAdded + c.gesturesAdded + c.accentsAdded} nuevos
          </span>
          <span className="text-sky-700 dark:text-sky-300">
            ~{c.viewsModified + c.gesturesModified + c.accentsModified} cambios
          </span>
          <span className="text-rose-700 dark:text-rose-300">
            -{c.viewsRemoved + c.gesturesRemoved + c.accentsRemoved} quitados
          </span>
          {(c.viewsLocked + c.gesturesLocked + c.accentsLocked) > 0 && (
            <span className="text-amber-700 dark:text-amber-300 flex items-center gap-1">
              <Lock className="w-3 h-3" />
              {c.viewsLocked + c.gesturesLocked + c.accentsLocked} protegidos
            </span>
          )}
          {(validatorErrorsCount > 0 || validatorWarningsCount > 0) && (
            <span className="text-md-on-surface-variant ml-auto">
              Validador: {validatorErrorsCount} err · {validatorWarningsCount} adv
            </span>
          )}
        </div>

        <div className="p-4 overflow-y-auto space-y-3 flex-1">
          <DiffTrackSection
            title="Pista 1 · Planos (Vistas y encuadres)"
            subtitle={`${current.viewBeats.length} actuales → ${proposed.viewBeats.length} propuestos`}
            trackLocked={Boolean(locks.views)}
            accepted={acceptViews}
            onToggleTrack={() => setAcceptViews((v) => !v)}
            entries={diff.views}
            excludedIds={excludedViewIds}
            onToggleEntry={(id) => toggleSet(setExcludedViewIds, id)}
          />
          <DiffTrackSection
            title="Pista 2 · Actuaciones y líneas"
            subtitle={`${current.gestureBeats.length} actuales → ${proposed.gestureBeats.length} propuestos`}
            trackLocked={Boolean(locks.gestures)}
            accepted={acceptGestures}
            onToggleTrack={() => setAcceptGestures((v) => !v)}
            entries={diff.gestures}
            excludedIds={excludedGestureIds}
            onToggleEntry={(id) => toggleSet(setExcludedGestureIds, id)}
          />
          <DiffTrackSection
            title="Pista 3 · Acciones y acentos"
            subtitle={`${current.accents.length} actuales → ${proposed.accents.length} propuestos`}
            trackLocked={Boolean(locks.accents)}
            accepted={acceptAccents}
            onToggleTrack={() => setAcceptAccents((v) => !v)}
            entries={diff.accents}
            excludedIds={excludedAccentIds}
            onToggleEntry={(id) => toggleSet(setExcludedAccentIds, id)}
          />
        </div>

        <div className="px-4 py-3 border-t border-md-outline-variant bg-md-surface-low flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-md-on-surface-variant">
            Los bloques o pistas con candado siempre se conservan intactos.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDiscard}
              className="px-3 py-1.5 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer"
            >
              Descartar
            </button>
            <button
              type="button"
              disabled={!anyTrackAccepted}
              onClick={() =>
                onApply({
                  acceptViews: !locks.views && acceptViews,
                  acceptGestures: !locks.gestures && acceptGestures,
                  acceptAccents: !locks.accents && acceptAccents,
                  excludedViewIds: [...excludedViewIds],
                  excludedGestureIds: [...excludedGestureIds],
                  excludedAccentIds: [...excludedAccentIds],
                })
              }
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Aplicar selección</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
