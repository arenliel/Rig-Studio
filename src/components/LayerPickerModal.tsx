import {
  Check,
  FileImage,
  Folder,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatParsedTokensLabel,
  getPsdFolders,
  parseLayerNomenclature,
} from '../rig/nomenclature';
import { buildThumbnailsMap } from '../rig/psdImporter';
import type {
  RigAssetBundle,
  RigLayerViewScope,
  RigRole,
} from '../types/rig';

export interface LayerPickerFilterHint {
  roles?: RigRole[];
  side?: 'Left' | 'Right' | 'Center';
  armPass?: 'Behind' | 'Front';
  view?: RigLayerViewScope;
  allowShared?: boolean;
  label?: string;
}

interface LayerPickerModalProps {
  isOpen: boolean;
  title: string;
  targetDescription?: string;
  bundle: RigAssetBundle;
  thumbnails?: Record<string, string>;
  currentPath?: string;
  mode?: 'layer' | 'folder';
  filterHint?: LayerPickerFilterHint;
  allowUploadPng?: boolean;
  allowClear?: boolean;
  uploadNotice?: string;
  onSelect: (path: string) => void;
  onUploadPng?: (file: File) => void | Promise<void>;
  onClear?: () => void;
  onClose: () => void;
}

function matchesSideHint(
  parsedSide: ReturnType<typeof parseLayerNomenclature>['side'],
  wantedSide?: 'Left' | 'Right' | 'Center'
): boolean {
  if (!wantedSide || !parsedSide || parsedSide === 'center' || parsedSide === 'side') {
    return true;
  }
  if (wantedSide === 'Left') {
    return parsedSide === 'left' || parsedSide === 'near';
  }
  if (wantedSide === 'Right') {
    return parsedSide === 'right' || parsedSide === 'far';
  }
  return true;
}

export function LayerPickerModal({
  isOpen,
  title,
  targetDescription,
  bundle,
  thumbnails: externalThumbnails,
  currentPath = '',
  mode = 'layer',
  filterHint,
  allowUploadPng = mode === 'layer',
  allowClear = false,
  uploadNotice = 'El PNG que subas se guarda dentro del personaje en tu biblioteca (no modifica tu archivo .psd original).',
  onSelect,
  onUploadPng,
  onClear,
  onClose,
}: LayerPickerModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<'psd' | 'png'>('psd');
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab('psd');
    setSearch('');
    setShowAll(false);
    setUploading(false);
  }, [isOpen, title, currentPath, mode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const computedThumbnails = useMemo(() => {
    if (externalThumbnails && Object.keys(externalThumbnails).length > 0) {
      return externalThumbnails;
    }
    return buildThumbnailsMap(bundle.rawImages);
  }, [externalThumbnails, bundle.rawImages]);

  const allEntries = useMemo(() => {
    if (mode === 'folder') {
      const folders = getPsdFolders(bundle.rawLayers);
      return folders.map((folderPath) => {
        const prefix = `${folderPath}/`;
        const childPaths = Object.keys(bundle.rawLayers).filter((p) =>
          p.startsWith(prefix)
        );
        const previewPath =
          childPaths.find((p) => Boolean(computedThumbnails[p])) || childPaths[0];
        const parsed = parseLayerNomenclature(folderPath);
        return {
          path: folderPath,
          name: folderPath.split('/').pop() || folderPath,
          parsed,
          thumbUrl: previewPath ? computedThumbnails[previewPath] : undefined,
          subInfo: `${childPaths.length} capas`,
        };
      });
    }

    return Object.keys(bundle.rawLayers)
      .filter((k) => !k.startsWith('CustomSwap/'))
      .sort((a, b) => a.localeCompare(b))
      .map((rawPath) => {
        const meta = bundle.rawLayers[rawPath];
        const parsed = parseLayerNomenclature(rawPath);
        return {
          path: rawPath,
          name: meta?.name || rawPath.split('/').pop() || rawPath,
          parsed,
          thumbUrl: computedThumbnails[rawPath],
          subInfo: meta ? `${meta.w}×${meta.h}px` : '',
        };
      });
  }, [mode, bundle.rawLayers, computedThumbnails]);

  const hasSmartFilter = Boolean(
    filterHint &&
      (filterHint.roles?.length ||
        filterHint.side ||
        filterHint.armPass ||
        filterHint.view)
  );

  const smartFilteredEntries = useMemo(() => {
    if (!hasSmartFilter || showAll || !filterHint) return allEntries;
    const matched = allEntries.filter((entry) => {
      if (filterHint.view) {
        const candView = entry.parsed.view;
        const viewOk =
          candView === filterHint.view ||
          (Boolean(filterHint.allowShared) && candView === 'shared');
        if (!viewOk) return false;
      }
      if (
        filterHint.roles &&
        filterHint.roles.length > 0 &&
        !filterHint.roles.includes(entry.parsed.role)
      ) {
        return false;
      }
      if (!matchesSideHint(entry.parsed.side, filterHint.side)) {
        return false;
      }
      if (filterHint.armPass) {
        const expectedDepth = filterHint.armPass === 'Behind' ? 'under' : 'over';
        if (entry.parsed.depth && entry.parsed.depth !== expectedDepth && entry.parsed.depth !== 'base') {
          return false;
        }
      }
      return true;
    });
    if (filterHint.view && filterHint.allowShared) {
      matched.sort((a, b) => {
        const aExact = a.parsed.view === filterHint.view ? 0 : 1;
        const bExact = b.parsed.view === filterHint.view ? 0 : 1;
        return aExact - bExact;
      });
    }
    return matched;
  }, [allEntries, hasSmartFilter, showAll, filterHint]);

  const visibleEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base =
      smartFilteredEntries.length > 0 || showAll || !hasSmartFilter
        ? smartFilteredEntries
        : allEntries;
    if (!q) return base;
    return base.filter(
      (item) =>
        item.path.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q)
    );
  }, [smartFilteredEntries, allEntries, showAll, hasSmartFilter, search]);

  if (!isOpen) return null;

  const isAutoFallbackAll =
    hasSmartFilter && !showAll && smartFilteredEntries.length === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-md-scrim backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-md-surface-high border border-md-outline-variant rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-md-outline-variant flex items-start justify-between gap-3 bg-md-surface-container">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-md-on-surface truncate">
              {title}
            </h2>
            {targetDescription && (
              <p className="text-[11px] text-md-primary mt-0.5 truncate">
                {targetDescription}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-highest cursor-pointer shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        {allowUploadPng && onUploadPng && (
          <div className="px-4 pt-2.5 border-b border-md-outline-variant flex items-center gap-2 bg-md-surface-low">
            <button
              type="button"
              onClick={() => setActiveTab('psd')}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                activeTab === 'psd'
                  ? 'border-md-primary text-md-on-surface'
                  : 'border-transparent text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              Del PSD ({allEntries.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('png')}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                activeTab === 'png'
                  ? 'border-emerald-600 dark:border-emerald-500 text-emerald-800 dark:text-emerald-200'
                  : 'border-transparent text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              Subir PNG
            </button>
          </div>
        )}

        {activeTab === 'psd' ? (
          <>
            {/* Search */}
            <div className="p-3 border-b border-md-outline-variant space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-md-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    mode === 'folder'
                      ? 'Buscar carpeta por nombre o ruta...'
                      : 'Buscar capa por nombre o ruta...'
                  }
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                />
              </div>
              {hasSmartFilter && !showAll && (
                <div className="flex items-center justify-between text-[11px] text-md-on-surface-variant">
                  <span>
                    {isAutoFallbackAll
                      ? 'Sin coincidencias exactas para este rol/lado · mostrando todas.'
                      : `Filtro inteligente activo${filterHint?.label ? ` (${filterHint.label})` : ''}: ${smartFilteredEntries.length} sugeridas`}
                  </span>
                </div>
              )}
            </div>

            {/* List with Thumbnails */}
            <div className="flex-1 overflow-y-auto studio-scroll p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 content-start">
              {visibleEntries.length === 0 ? (
                <div className="col-span-full py-10 text-center text-xs text-md-on-surface-variant">
                  No se encontraron {mode === 'folder' ? 'carpetas' : 'capas'} con esa búsqueda.
                </div>
              ) : (
                visibleEntries.map((item) => {
                  const isCurrent = currentPath === item.path;
                  const tokenSummary = formatParsedTokensLabel(item.parsed);
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        onSelect(item.path);
                        onClose();
                      }}
                      className={`flex items-center gap-2.5 p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-md-secondary-container border-md-primary/50 text-md-on-secondary-container'
                          : 'bg-md-surface-lowest border-md-outline-variant hover:bg-md-surface-container text-md-on-surface'
                      }`}
                    >
                      <div className="w-11 h-11 rounded-md bg-md-surface-container border border-md-outline-variant flex items-center justify-center overflow-hidden shrink-0">
                        {item.thumbUrl ? (
                          <img
                            src={item.thumbUrl}
                            alt={item.name}
                            className="max-w-full max-h-full object-contain"
                          />
                        ) : mode === 'folder' ? (
                          <Folder className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        ) : (
                          <FileImage className="w-4 h-4 text-md-on-surface-variant" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium truncate">
                            {item.name}
                          </span>
                          {isCurrent && (
                            <Check className="w-3.5 h-3.5 text-md-primary shrink-0" />
                          )}
                        </div>
                        <div
                          className="text-[10px] font-mono text-md-on-surface-variant truncate"
                          title={item.path}
                        >
                          {item.path}
                        </div>
                        <div className="text-[10px] text-md-on-surface-variant/80 truncate mt-0.5">
                          {item.subInfo}
                          {tokenSummary ? ` · ${tokenSummary}` : ''}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Bottom bar: "Ver todas" toggle + clear option */}
            <div className="px-4 py-2.5 border-t border-md-outline-variant bg-md-surface-container flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                {hasSmartFilter && (
                  <label className="inline-flex items-center gap-2 text-xs text-md-on-surface cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showAll}
                      onChange={(e) => setShowAll(e.target.checked)}
                      className="rounded border-md-outline bg-md-surface-lowest accent-md-primary"
                    />
                    <span>Ver todas ({allEntries.length})</span>
                  </label>
                )}
              </div>

              <div className="flex items-center gap-2">
                {allowClear && onClear && (
                  <button
                    type="button"
                    onClick={() => {
                      onClear();
                      onClose();
                    }}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-md-outline-variant text-md-on-surface-variant hover:bg-md-surface-highest cursor-pointer"
                  >
                    Quitar asignación
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs rounded-lg bg-md-surface-highest hover:brightness-105 text-md-on-surface cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </>
        ) : (
          /* Subir PNG Tab */
          <div className="p-5 space-y-4">
            <div className="p-3 rounded-lg border border-amber-600/35 dark:border-amber-500/35 bg-amber-500/12 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              <span className="font-semibold">Nota de almacenamiento:</span> {uploadNotice}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/webp,image/jpeg"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f || !onUploadPng) return;
                setUploading(true);
                try {
                  await onUploadPng(f);
                  onClose();
                } finally {
                  setUploading(false);
                }
              }}
            />

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-10 px-4 rounded-xl border-2 border-dashed border-md-outline-variant hover:border-emerald-600/60 dark:hover:border-emerald-500/60 bg-md-surface-lowest hover:bg-emerald-500/5 transition-colors flex flex-col items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-7 h-7 text-emerald-700 dark:text-emerald-400" />
              <span className="text-sm font-medium text-md-on-surface">
                {uploading ? 'Cargando PNG…' : 'Seleccionar archivo PNG / WebP'}
              </span>
              <span className="text-[11px] text-md-on-surface-variant">
                Recomendado a tamaño de lienzo ({bundle.canvasWidth}×{bundle.canvasHeight}px) o recortado centrado
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
