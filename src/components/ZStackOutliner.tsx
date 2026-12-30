import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  RotateCcw,
  Unlock,
} from 'lucide-react';
import { useState } from 'react';
import type { RigSlotId } from '../types/rig';
import { isSlotHiddenInPreview, type ZStackEntryInfo } from '../rig/zStack';

interface ZStackOutlinerProps {
  /** Entries in visual top-to-bottom order (index 0 = frontmost = last drawn) */
  entriesTopFirst: ZStackEntryInfo[];
  selectedSlot: RigSlotId;
  selectedSlots: RigSlotId[];
  showSelection?: boolean;
  hiddenSlots: ReadonlySet<string>;
  lockedSlots?: ReadonlySet<string>;
  /** Entry IDs whose visual Z index differs from their default automatic rank */
  customModifiedIds?: ReadonlySet<string>;
  hasCustomOrder: boolean;
  onSelectEntry: (
    slotId: RigSlotId,
    isAdditive: boolean,
    armPass?: 'Behind' | 'Front'
  ) => void;
  onToggleHide: (entry: ZStackEntryInfo) => void;
  onToggleLock?: (entry: ZStackEntryInfo) => void;
  onShowAll: () => void;
  onReorder: (draggedId: string, targetId: string, position: 'above' | 'below') => void;
  onNudgeEntry?: (entryId: string, direction: 'up' | 'down') => void;
  onResetOrder: () => void;
  showHeaderActions?: boolean;
  /** Optional thumbnail resolver (data URL / object URL) per Z-stack entry */
  getEntryThumb?: (entry: ZStackEntryInfo) => string | undefined;
}

export function ZStackOutliner({
  entriesTopFirst,
  selectedSlot,
  selectedSlots,
  showSelection = true,
  hiddenSlots,
  lockedSlots,
  customModifiedIds,
  hasCustomOrder,
  onSelectEntry,
  onToggleHide,
  onToggleLock,
  onShowAll,
  onReorder,
  onNudgeEntry,
  onResetOrder,
  showHeaderActions = true,
  getEntryThumb,
}: ZStackOutlinerProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: 'above' | 'below';
  } | null>(null);

  const hiddenCount = hiddenSlots.size;
  const total = entriesTopFirst.length;
  const selSet = showSelection
    ? new Set(selectedSlots.length > 0 ? selectedSlots : [selectedSlot])
    : new Set<RigSlotId>();

  return (
    <div className="space-y-2">
      <div className="px-2 flex items-center justify-between gap-2 text-[11px]">
        <span className="text-md-on-surface-variant truncate">
          Frente arriba <span aria-hidden="true">·</span> Atrás abajo
        </span>
        {showHeaderActions && (
          <div className="flex items-center gap-2 shrink-0">
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={onShowAll}
                className="text-[11px] font-medium text-md-primary hover:underline cursor-pointer whitespace-nowrap"
                title="Volver a mostrar todas las capas ocultas en vista previa"
              >
                Mostrar todo ({hiddenCount})
              </button>
            )}
            {hasCustomOrder && (
              <button
                type="button"
                onClick={onResetOrder}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-md-primary hover:underline cursor-pointer whitespace-nowrap"
                title="Restaurar el orden anatómico automático de esta vista"
              >
                <RotateCcw className="w-3 h-3" />
                Restaurar Z
              </button>
            )}
          </div>
        )}
      </div>

      {total === 0 ? (
        <div className="px-3 py-6 text-center text-xs text-md-on-surface-variant border border-dashed border-md-outline-variant rounded-2xl">
          No hay capas dibujables disponibles en esta vista.
        </div>
      ) : (
        <div
          className="divide-y divide-md-outline-variant/50 rounded-2xl bg-md-surface-lowest md-elevation-1 overflow-hidden"
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropTarget(null);
            }
          }}
        >
          {entriesTopFirst.map((entry, idx) => {
            const drawOrderRank = total - idx;
            const isSelected = selSet.has(entry.slotId);
            const isHidden = isSlotHiddenInPreview(
              hiddenSlots,
              entry.id,
              entry.armSide,
              entry.armPass
            );
            const isLocked = Boolean(
              lockedSlots && (lockedSlots.has(entry.slotId) || lockedSlots.has(entry.id))
            );
            const isCustomZ = Boolean(customModifiedIds?.has(entry.id));
            const isDragging = draggedId === entry.id;
            const isDropAbove = dropTarget?.id === entry.id && dropTarget.position === 'above';
            const isDropBelow = dropTarget?.id === entry.id && dropTarget.position === 'below';

            return (
              <div
                key={entry.id}
                draggable
                tabIndex={0}
                onKeyDown={(e) => {
                  if (!onNudgeEntry || !e.altKey) return;
                  if (e.key === 'ArrowUp' && idx > 0) {
                    e.preventDefault();
                    onNudgeEntry(entry.id, 'up');
                  } else if (e.key === 'ArrowDown' && idx < total - 1) {
                    e.preventDefault();
                    onNudgeEntry(entry.id, 'down');
                  }
                }}
                onDragStart={(e) => {
                  setDraggedId(entry.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', entry.id);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  const rect = e.currentTarget.getBoundingClientRect();
                  const relY = e.clientY - rect.top;
                  const position: 'above' | 'below' = relY < rect.height / 2 ? 'above' : 'below';
                  if (dropTarget?.id !== entry.id || dropTarget.position !== position) {
                    setDropTarget({ id: entry.id, position });
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const srcId = draggedId || e.dataTransfer.getData('text/plain');
                  if (srcId && srcId !== entry.id && dropTarget?.id === entry.id) {
                    onReorder(srcId, entry.id, dropTarget.position);
                  }
                  setDraggedId(null);
                  setDropTarget(null);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDropTarget(null);
                }}
                onClick={(e) =>
                  onSelectEntry(entry.slotId, e.ctrlKey || e.metaKey, entry.armPass)
                }
                className={`group relative flex items-center gap-1.5 px-2 py-2 select-none cursor-pointer transition-colors duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-md-primary ${
                  isDragging
                    ? 'opacity-40 bg-md-surface-high'
                    : isSelected
                      ? 'bg-md-secondary-container text-md-on-secondary-container'
                      : 'hover:bg-md-surface-container text-md-on-surface'
                } ${isHidden ? 'opacity-50' : ''}`}
              >
                {isDropAbove && (
                  <div className="pointer-events-none absolute top-0 left-0 right-0 h-[2px] bg-md-primary" />
                )}
                {isDropBelow && (
                  <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] bg-md-primary" />
                )}

                <span
                  className="text-md-on-surface-variant/60 hover:text-md-on-surface cursor-grab active:cursor-grabbing shrink-0"
                  title="Arrastrar para cambiar orden Z (o Alt+↑/↓)"
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <GripVertical className="w-3.5 h-3.5" />
                </span>

                <span
                  className={`w-5 text-right text-[11px] font-mono tabular-nums shrink-0 ${
                    isCustomZ ? 'text-md-warning font-semibold' : 'text-md-on-surface-variant'
                  }`}
                  title={isCustomZ ? 'Orden Z modificado respecto al automático' : undefined}
                >
                  {drawOrderRank}
                </span>

                {getEntryThumb && (() => {
                  const thumb = getEntryThumb(entry);
                  return (
                    <span className="w-6 h-6 rounded border border-md-outline-variant/70 stage-checker shrink-0 overflow-hidden flex items-center justify-center">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt=""
                          className="w-full h-full object-contain"
                          draggable={false}
                        />
                      ) : (
                        <span className="text-[9px] font-mono text-md-on-surface-variant/50">
                          —
                        </span>
                      )}
                    </span>
                  );
                })()}

                <div className="min-w-0 flex-1 flex items-center gap-1.5">
                  <span
                    className={`text-xs font-medium truncate ${
                      isHidden ? 'line-through text-md-on-surface-variant' : ''
                    }`}
                  >
                    {entry.label}
                  </span>
                  {isCustomZ && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-md-warning shrink-0"
                      title="Orden Z modificado manualmente"
                    />
                  )}
                  <span className="text-[11px] text-md-on-surface-variant truncate shrink-0">
                    {entry.category}
                    {entry.hasClippedShadow ? ' · Sombra' : ''}
                  </span>
                </div>

                {/* Hover/Focus Nudge Up/Down Controls + Lock + Eye */}
                <div className="flex items-center gap-0.5 shrink-0">
                  {onNudgeEntry && (
                    <div className="hidden group-hover:flex group-focus-within:flex items-center">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          onNudgeEntry(entry.id, 'up');
                        }}
                        title="Subir una capa (Alt+↑)"
                        aria-label={`Subir ${entry.label}`}
                        className="w-5 h-6 flex items-center justify-center rounded text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === total - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          onNudgeEntry(entry.id, 'down');
                        }}
                        title="Bajar una capa (Alt+↓)"
                        aria-label={`Bajar ${entry.label}`}
                        className="w-5 h-6 flex items-center justify-center rounded text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {onToggleLock && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLock(entry);
                      }}
                      title={
                        isLocked
                          ? 'Desbloquear selección en lienzo'
                          : 'Bloquear capa en lienzo (el clic pasa a capas detrás)'
                      }
                      aria-label={isLocked ? `Desbloquear ${entry.label}` : `Bloquear ${entry.label}`}
                      className={`w-6 h-6 items-center justify-center rounded-full transition-colors cursor-pointer shrink-0 ${
                        isLocked
                          ? 'flex text-md-warning bg-md-warning/15'
                          : 'hidden group-hover:flex group-focus-within:flex text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                      }`}
                    >
                      {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleHide(entry);
                    }}
                    title={
                      isHidden
                        ? 'Mostrar capa en vista previa'
                        : 'Ocultar capa temporalmente para inspeccionar detrás'
                    }
                    aria-label={isHidden ? `Mostrar ${entry.label}` : `Ocultar ${entry.label}`}
                    className={`w-7 h-7 flex items-center justify-center rounded-full transition-colors cursor-pointer shrink-0 ${
                      isHidden
                        ? 'text-md-primary hover:bg-md-surface-high'
                        : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                    }`}
                  >
                    {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
