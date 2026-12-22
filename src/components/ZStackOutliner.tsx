import { Eye, EyeOff, GripVertical, RotateCcw } from 'lucide-react';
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
  hasCustomOrder: boolean;
  onSelectEntry: (
    slotId: RigSlotId,
    isAdditive: boolean,
    armPass?: 'Behind' | 'Front'
  ) => void;
  onToggleHide: (entry: ZStackEntryInfo) => void;
  onShowAll: () => void;
  onReorder: (draggedId: string, targetId: string, position: 'above' | 'below') => void;
  onResetOrder: () => void;
  showHeaderActions?: boolean;
}

export function ZStackOutliner({
  entriesTopFirst,
  selectedSlot,
  selectedSlots,
  showSelection = true,
  hiddenSlots,
  hasCustomOrder,
  onSelectEntry,
  onToggleHide,
  onShowAll,
  onReorder,
  onResetOrder,
  showHeaderActions = true,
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
                className="text-[10px] font-medium text-cyan-700 dark:text-cyan-300 hover:text-cyan-900 dark:hover:text-cyan-200 cursor-pointer whitespace-nowrap"
                title="Volver a mostrar todas las capas ocultas en vista previa"
              >
                Mostrar todo ({hiddenCount})
              </button>
            )}
            {hasCustomOrder && (
              <button
                type="button"
                onClick={onResetOrder}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-300 cursor-pointer whitespace-nowrap"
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
        <div className="px-3 py-6 text-center text-xs text-md-on-surface-variant border border-dashed border-md-outline-variant rounded-lg">
          No hay capas dibujables disponibles en esta vista.
        </div>
      ) : (
        <div
          className="divide-y divide-md-outline-variant/60 border border-md-outline-variant rounded-lg bg-md-surface-lowest overflow-hidden"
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
            const isDragging = draggedId === entry.id;
            const isDropAbove = dropTarget?.id === entry.id && dropTarget.position === 'above';
            const isDropBelow = dropTarget?.id === entry.id && dropTarget.position === 'below';

            return (
              <div
                key={entry.id}
                draggable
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
                className={`relative flex items-center gap-1.5 px-1.5 py-1.5 select-none cursor-pointer transition-colors duration-150 ${
                  isDragging
                    ? 'opacity-40 bg-md-surface-high'
                    : isSelected
                      ? 'bg-md-secondary-container/80 text-md-on-secondary-container'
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
                  title="Arrastrar para cambiar el orden Z real"
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <GripVertical className="w-3.5 h-3.5" />
                </span>

                <span className="w-5 text-right text-[10px] font-mono tabular-nums text-md-on-surface-variant shrink-0">
                  {drawOrderRank}
                </span>

                <div className="min-w-0 flex-1 flex items-center gap-1.5">
                  <span
                    className={`text-[11px] font-medium truncate ${
                      isHidden ? 'line-through text-md-on-surface-variant' : ''
                    }`}
                  >
                    {entry.label}
                  </span>
                  <span className="text-[10px] text-md-on-surface-variant truncate shrink-0">
                    {entry.category}
                    {entry.hasClippedShadow ? ' · Sombra' : ''}
                  </span>
                </div>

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
                  className={`p-1 rounded transition-colors cursor-pointer shrink-0 ${
                    isHidden
                      ? 'text-cyan-700 dark:text-cyan-300 hover:bg-md-surface-high'
                      : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                  }`}
                >
                  {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
