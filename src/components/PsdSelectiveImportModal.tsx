import {
  Check,
  ChevronDown,
  ChevronRight,
  FileImage,
  FoldVertical,
  Folder,
  FolderOpen,
  Search,
  UnfoldVertical,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { PsdInspectionResult, PsdTreeNode } from '../rig/psdImporter';

export interface PsdSelectiveImportModalProps {
  open: boolean;
  mode: 'import' | 'replace';
  inspected: PsdInspectionResult | null;
  targetFolder?: string;
  availableFolders?: string[];
  replaceTarget?: {
    path: string;
    name: string;
    thumbUrl?: string;
    w: number;
    h: number;
  } | null;
  onClose: () => void;
  onConfirmImport: (opts: {
    selectedPaths: string[];
    targetFolder?: string;
    overwriteExisting: boolean;
  }) => void;
  onConfirmReplace: (opts: {
    sourcePath: string;
    adoptBounds: boolean;
  }) => void;
}

function collectLayerPaths(node: PsdTreeNode): string[] {
  if (node.type === 'layer') return [node.path];
  const out: string[] = [];
  for (const child of node.children || []) {
    out.push(...collectLayerPaths(child));
  }
  return out;
}

function collectFolderPaths(nodes: PsdTreeNode[]): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    if (n.type === 'folder') {
      out.push(n.path);
      if (n.children) out.push(...collectFolderPaths(n.children));
    }
  }
  return out;
}

export function PsdSelectiveImportModal({
  open,
  mode,
  inspected,
  targetFolder = '',
  availableFolders = [],
  replaceTarget = null,
  onClose,
  onConfirmImport,
  onConfirmReplace,
}: PsdSelectiveImportModalProps) {
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set());
  const [pickedReplacePath, setPickedReplacePath] = useState<string>('');
  const [adoptBounds, setAdoptBounds] = useState(true);
  const [destMode, setDestMode] = useState<'original' | 'folder'>(
    targetFolder ? 'folder' : 'original'
  );
  const [chosenFolder, setChosenFolder] = useState(targetFolder);
  const [overwriteExisting, setOverwriteExisting] = useState(true);

  useEffect(() => {
    if (!open || !inspected) return;
    setSearch('');
    setExpanded({});
    setSelectedSet(new Set());
    setAdoptBounds(true);
    setDestMode(targetFolder ? 'folder' : 'original');
    setChosenFolder(targetFolder);
    setOverwriteExisting(true);

    // Pre-select matching leaf name if replacing a layer
    if (mode === 'replace' && replaceTarget) {
      const targetLeaf = replaceTarget.name.toLowerCase();
      const allPaths = Object.keys(inspected.rawLayers);
      const exactMatch =
        allPaths.find((p) => p === replaceTarget.path) ||
        allPaths.find((p) => (inspected.rawLayers[p]?.name || '').toLowerCase() === targetLeaf) ||
        '';
      setPickedReplacePath(exactMatch);
    } else {
      setPickedReplacePath('');
    }
  }, [open, inspected, mode, targetFolder, replaceTarget]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredTree = useMemo<PsdTreeNode[]>(() => {
    if (!inspected) return [];
    const q = search.trim().toLowerCase();
    if (!q) return inspected.tree;
    const filterNode = (node: PsdTreeNode): PsdTreeNode | null => {
      if (node.type === 'layer') {
        return node.path.toLowerCase().includes(q) || node.name.toLowerCase().includes(q)
          ? node
          : null;
      }
      const children = (node.children || [])
        .map(filterNode)
        .filter((c): c is PsdTreeNode => c !== null);
      return children.length > 0 ? { ...node, children } : null;
    };
    return inspected.tree
      .map(filterNode)
      .filter((n): n is PsdTreeNode => n !== null);
  }, [inspected, search]);

  if (!open || !inspected) return null;

  const allFolderPaths = collectFolderPaths(inspected.tree);
  const allLayerPaths = Object.keys(inspected.rawLayers);
  const pickedReplaceMeta = pickedReplacePath ? inspected.rawLayers[pickedReplacePath] : undefined;
  const pickedReplaceThumb = pickedReplacePath ? inspected.thumbnails[pickedReplacePath] : undefined;

  const setAllExpanded = (isOpen: boolean) => {
    const next: Record<string, boolean> = {};
    for (const fp of allFolderPaths) next[fp] = isOpen;
    setExpanded(next);
  };

  const toggleLayer = (path: string) => {
    if (mode === 'replace') {
      setPickedReplacePath(path);
      return;
    }
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleFolderSelection = (node: PsdTreeNode) => {
    if (mode !== 'import') return;
    const paths = collectLayerPaths(node);
    if (paths.length === 0) return;
    setSelectedSet((prev) => {
      const next = new Set(prev);
      const allSelected = paths.every((p) => next.has(p));
      for (const p of paths) {
        if (allSelected) next.delete(p);
        else next.add(p);
      }
      return next;
    });
  };

  const selectAllVisible = () => {
    const paths = filteredTree.flatMap(collectLayerPaths);
    setSelectedSet(new Set(paths));
  };

  const clearSelection = () => {
    setSelectedSet(new Set());
  };

  const renderNodes = (nodes: PsdTreeNode[], depth = 0) =>
    nodes.map((node) => {
      if (node.type === 'folder') {
        const isOpen =
          expanded[node.path] !== undefined
            ? expanded[node.path]
            : depth < 1 || Boolean(search.trim());
        const childLayers = collectLayerPaths(node);
        const selectedCount = childLayers.filter((p) => selectedSet.has(p)).length;
        const allChecked = childLayers.length > 0 && selectedCount === childLayers.length;
        const someChecked = selectedCount > 0 && !allChecked;

        return (
          <div key={node.id}>
            <div
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className="flex items-center gap-1.5 py-1.5 pr-2 rounded-md text-xs text-md-on-surface hover:bg-md-surface-container transition-colors select-none"
            >
              <button
                type="button"
                aria-label={isOpen ? `Contraer ${node.name}` : `Expandir ${node.name}`}
                onClick={() => setExpanded((prev) => ({ ...prev, [node.path]: !isOpen }))}
                className="p-0.5 text-md-on-surface-variant hover:text-md-on-surface cursor-pointer shrink-0"
              >
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>

              {mode === 'import' && (
                <button
                  type="button"
                  aria-label={`Seleccionar carpeta ${node.name}`}
                  onClick={() => toggleFolderSelection(node)}
                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    allChecked
                      ? 'bg-md-primary border-md-primary text-md-on-primary'
                      : someChecked
                        ? 'bg-md-primary/20 border-md-primary text-md-primary'
                        : 'border-md-outline-variant bg-md-surface-lowest'
                  }`}
                >
                  {(allChecked || someChecked) && (
                    <Check className={`w-2.5 h-2.5 ${someChecked ? 'opacity-70' : ''}`} />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setExpanded((prev) => ({ ...prev, [node.path]: !isOpen }))}
                className="flex items-center gap-1.5 flex-1 min-w-0 text-left cursor-pointer"
              >
                {isOpen ? (
                  <FolderOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <span className="truncate font-medium">{node.name}</span>
              </button>

              <span className="text-[10px] font-mono tabular-nums text-md-on-surface-variant shrink-0">
                {mode === 'import' && selectedCount > 0
                  ? `${selectedCount}/${childLayers.length}`
                  : childLayers.length}
              </span>
            </div>
            {isOpen && node.children && <div>{renderNodes(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const isPicked =
        mode === 'replace' ? pickedReplacePath === node.path : selectedSet.has(node.path);

      return (
        <button
          key={node.id}
          type="button"
          onClick={() => toggleLayer(node.path)}
          style={{ paddingLeft: `${depth * 14 + 26}px` }}
          className={`w-full flex items-center gap-2 py-1.5 pr-2 rounded-md text-left text-xs transition-colors cursor-pointer ${
            isPicked
              ? 'bg-md-secondary-container text-md-on-secondary-container'
              : 'text-md-on-surface hover:bg-md-surface-container'
          }`}
        >
          {mode === 'import' && (
            <span
              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                isPicked
                  ? 'bg-md-primary border-md-primary text-md-on-primary'
                  : 'border-md-outline-variant bg-md-surface-lowest'
              }`}
            >
              {isPicked && <Check className="w-2.5 h-2.5" />}
            </span>
          )}
          <div className="w-7 h-7 rounded bg-md-surface-lowest border border-md-outline-variant flex items-center justify-center overflow-hidden shrink-0">
            {node.thumbUrl ? (
              <img
                src={node.thumbUrl}
                alt={node.name}
                className="max-w-full max-h-full object-contain"
              />
            ) : (
              <FileImage className="w-3.5 h-3.5 text-md-on-surface-variant" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[11px] font-medium">{node.name}</div>
            <div className="text-[10px] font-mono tabular-nums text-md-on-surface-variant truncate">
              {node.w}×{node.h}px
              {mode === 'replace' && pickedReplacePath === node.path ? ' · Seleccionada' : ''}
            </div>
          </div>
        </button>
      );
    });

  const canConfirm =
    mode === 'replace' ? Boolean(pickedReplacePath) : selectedSet.size > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={
        mode === 'replace' ? 'Reemplazar capa desde .PSD' : 'Importar capas seleccionadas de .PSD'
      }
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-xl border border-md-outline-variant bg-md-surface-low text-md-on-surface shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-md-outline-variant">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-md-on-surface truncate">
              {mode === 'replace'
                ? 'Elegir capa de reemplazo desde .PSD'
                : 'Importar selección desde .PSD'}
            </h2>
            <p className="text-[11px] text-md-on-surface-variant mt-0.5 truncate">
              <span className="font-mono text-md-on-surface">{inspected.fileName}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">
                {inspected.canvasWidth}×{inspected.canvasHeight}px
              </span>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">{allLayerPaths.length} capas</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Side-by-side preview in replace mode */}
        {mode === 'replace' && replaceTarget && (
          <div className="px-4 py-3 border-b border-md-outline-variant bg-md-surface-lowest flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-lg bg-md-surface-low border border-md-outline-variant flex items-center justify-center overflow-hidden shrink-0">
                {replaceTarget.thumbUrl ? (
                  <img
                    src={replaceTarget.thumbUrl}
                    alt={replaceTarget.name}
                    className="max-w-full max-h-full object-contain"
                  />
                ) : (
                  <FileImage className="w-4 h-4 text-md-on-surface-variant" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[10px] text-md-on-surface-variant">Actual</div>
                <div className="text-xs font-medium text-md-on-surface truncate">
                  {replaceTarget.name}
                </div>
                <div className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
                  {replaceTarget.w}×{replaceTarget.h}px
                </div>
              </div>
            </div>

            <span className="text-xs text-md-on-surface-variant shrink-0">→</span>

            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-lg bg-md-surface-low border border-md-primary/40 flex items-center justify-center overflow-hidden shrink-0">
                {pickedReplaceThumb ? (
                  <img
                    src={pickedReplaceThumb}
                    alt={pickedReplaceMeta?.name || 'Nueva'}
                    className="max-w-full max-h-full object-contain"
                  />
                ) : (
                  <FileImage className="w-4 h-4 text-md-on-surface-variant/60" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[10px] text-md-primary">Reemplazo</div>
                <div className="text-xs font-medium text-md-on-surface truncate">
                  {pickedReplaceMeta ? pickedReplaceMeta.name : 'Elige una capa abajo'}
                </div>
                <div className="text-[10px] font-mono tabular-nums text-md-on-surface-variant">
                  {pickedReplaceMeta
                    ? `${pickedReplaceMeta.w}×${pickedReplaceMeta.h}px`
                    : '—'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Search + toolbar */}
        <div className="px-4 py-2.5 border-b border-md-outline-variant flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-md-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar capa o carpeta dentro del .PSD..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
            />
          </div>

          <button
            type="button"
            onClick={() => setAllExpanded(true)}
            title="Expandir todo"
            aria-label="Expandir todo"
            className="p-1.5 rounded-lg border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container cursor-pointer shrink-0"
          >
            <UnfoldVertical className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setAllExpanded(false)}
            title="Contraer todo"
            aria-label="Contraer todo"
            className="p-1.5 rounded-lg border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container cursor-pointer shrink-0"
          >
            <FoldVertical className="w-3.5 h-3.5" />
          </button>

          {mode === 'import' && (
            <div className="flex items-center gap-1 text-[11px] shrink-0">
              <button
                type="button"
                onClick={selectAllVisible}
                className="px-2 py-1 rounded-md border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface cursor-pointer whitespace-nowrap"
              >
                Todo
              </button>
              {selectedSet.size > 0 && (
                <button
                  type="button"
                  onClick={clearSelection}
                  className="px-2 py-1 rounded-md border border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface cursor-pointer whitespace-nowrap"
                >
                  Limpiar
                </button>
              )}
            </div>
          )}
        </div>

        {/* Tree */}
        <div className="flex-1 min-h-[220px] overflow-y-auto studio-scroll p-2 space-y-0.5">
          {filteredTree.length > 0 ? (
            renderNodes(filteredTree)
          ) : (
            <div className="py-10 text-center text-xs text-md-on-surface-variant">
              Ninguna capa coincide con «{search}».
            </div>
          )}
        </div>

        {/* Options + Footer */}
        <div className="px-4 py-3 border-t border-md-outline-variant bg-md-surface-lowest space-y-2.5">
          {mode === 'replace' ? (
            <label className="flex items-center gap-2 text-xs text-md-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={adoptBounds}
                onChange={(e) => setAdoptBounds(e.target.checked)}
                className="rounded border-md-outline-variant"
              />
              <span>Usar posición (X/Y) y tamaño de la capa del .PSD</span>
            </label>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-md-on-surface-variant">Destino:</span>
                <div className="inline-flex rounded-lg border border-md-outline-variant bg-md-surface-low p-0.5">
                  <button
                    type="button"
                    onClick={() => setDestMode('original')}
                    className={`px-2 py-1 text-[11px] rounded-md cursor-pointer whitespace-nowrap ${
                      destMode === 'original'
                        ? 'bg-md-primary text-md-on-primary'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    Ruta del .PSD
                  </button>
                  <button
                    type="button"
                    onClick={() => setDestMode('folder')}
                    className={`px-2 py-1 text-[11px] rounded-md cursor-pointer whitespace-nowrap ${
                      destMode === 'folder'
                        ? 'bg-md-primary text-md-on-primary'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    Carpeta específica
                  </button>
                </div>
                {destMode === 'folder' && (() => {
                  const folderOptions = Array.from(
                    new Set([
                      ...(targetFolder ? [targetFolder] : []),
                      'Shared',
                      'View-Front',
                      'View-3Q',
                      'View-Side',
                      'View-Back-3Q',
                      'View-Back-0',
                      ...availableFolders,
                    ])
                  );
                  return (
                    <select
                      aria-label="Carpeta de destino"
                      value={chosenFolder}
                      onChange={(e) => setChosenFolder(e.target.value)}
                      className="px-2 py-1 text-[11px] rounded-lg border border-md-outline-variant bg-md-surface-low text-md-on-surface max-w-[200px]"
                    >
                      <option value="">Raíz</option>
                      {folderOptions.map((fp) => (
                        <option key={fp} value={fp}>
                          {fp}
                        </option>
                      ))}
                    </select>
                  );
                })()}
              </div>

              <label className="flex items-center gap-1.5 text-[11px] text-md-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={overwriteExisting}
                  onChange={(e) => setOverwriteExisting(e.target.checked)}
                />
                <span>Sobrescribir si ya existe</span>
              </label>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-md-outline-variant text-md-on-surface hover:bg-md-surface-container cursor-pointer whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canConfirm}
              onClick={() => {
                if (mode === 'replace') {
                  if (!pickedReplacePath) return;
                  onConfirmReplace({ sourcePath: pickedReplacePath, adoptBounds });
                } else {
                  onConfirmImport({
                    selectedPaths: Array.from(selectedSet),
                    targetFolder: destMode === 'folder' ? chosenFolder : undefined,
                    overwriteExisting,
                  });
                }
              }}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary text-md-on-primary hover:brightness-110 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              {mode === 'replace'
                ? 'Reemplazar capa'
                : `Importar ${selectedSet.size} capa${selectedSet.size === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
