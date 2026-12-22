import {
  Check,
  FileImage,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getSuggestedElbowOrder } from '../rig/armResolver';
import { formatParsedTokensLabel, parseLayerNomenclature } from '../rig/nomenclature';
import { buildThumbnailsMap } from '../rig/psdImporter';
import type { ArmElbowOrder, RigAssetBundle } from '../types/rig';

export interface AddArmCombinationContext {
  side: 'Right' | 'Left';
  pass: 'Front' | 'Behind';
  upperArmPath: string;
  upperAngleLabel: string;
}

interface AddArmCombinationModalProps {
  context: AddArmCombinationContext | null;
  bundle: RigAssetBundle;
  thumbnails?: Record<string, string>;
  onCreatePsdCombination: (params: {
    context: AddArmCombinationContext;
    label: string;
    forearmPath: string;
    elbowOrder: Exclude<ArmElbowOrder, 'auto'>;
  }) => void;
  onCreatePngCombination: (params: {
    context: AddArmCombinationContext;
    label: string;
    file: File;
    elbowOrder: Exclude<ArmElbowOrder, 'auto'>;
  }) => void | Promise<void>;
  onClose: () => void;
}

export function AddArmCombinationModal({
  context,
  bundle,
  thumbnails: externalThumbnails,
  onCreatePsdCombination,
  onCreatePngCombination,
  onClose,
}: AddArmCombinationModalProps) {
  const pngInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<'psd' | 'png'>('psd');
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [selectedForearmPath, setSelectedForearmPath] = useState('');
  const [poseLabel, setPoseLabel] = useState('');
  const [elbowOrder, setElbowOrder] = useState<Exclude<ArmElbowOrder, 'auto'>>('forearm_over_upper');
  const [elbowTouched, setElbowTouched] = useState(false);
  const [pngFile, setPngFile] = useState<File | null>(null);
  const [pngPreviewUrl, setPngPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const computedThumbnails = useMemo(() => {
    if (externalThumbnails && Object.keys(externalThumbnails).length > 0) {
      return externalThumbnails;
    }
    return buildThumbnailsMap(bundle.rawImages);
  }, [externalThumbnails, bundle.rawImages]);

  useEffect(() => {
    if (!context) return;
    setMode('psd');
    setSearch('');
    setShowAll(false);
    setSelectedForearmPath('');
    setPoseLabel('');
    setElbowOrder('forearm_over_upper');
    setElbowTouched(false);
    setPngFile(null);
    setSubmitting(false);
  }, [context]);

  useEffect(() => {
    if (!pngFile) {
      setPngPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(pngFile);
    setPngPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pngFile]);

  useEffect(() => {
    if (!context) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [context, onClose]);

  const forearmCandidates = useMemo(() => {
    if (!context) return [];
    const seen = new Set<string>();
    const list: Array<{
      path: string;
      name: string;
      thumbUrl?: string;
      hint: string;
      isSuggested: boolean;
    }> = [];

    // 1. Discovered forearms already mapped into the rig (Body/* or View/Body/*)
    const posesBothSides = [
      ...bundle.capabilities.armPosesRight,
      ...bundle.capabilities.armPosesLeft,
    ];
    for (const p of posesBothSides) {
      if (!p.isSplit || !p.forearmPath) continue;
      if (seen.has(p.forearmPath)) continue;
      seen.add(p.forearmPath);
      const asset =
        bundle.nodes[p.forearmPath] ||
        bundle.nodes[`Frt/${p.forearmPath}`] ||
        bundle.nodes[`Aren/${p.forearmPath}`];
      const srcPath = asset?.sourcePath || p.forearmPath;
      const thumbUrl = computedThumbnails[srcPath];
      const isSameSide = p.side === context.side;
      list.push({
        path: p.forearmPath,
        name: p.forearmPath.split('/').pop() || p.label,
        thumbUrl,
        hint: `${p.side === 'Right' ? 'Der' : 'Izq'} · ${p.pass === 'Behind' ? 'Under' : 'Over'} · ${p.label}`,
        isSuggested: isSameSide,
      });
    }

    // 2. Raw PSD layers (filtered by forearm/arm unless Ver todas)
    for (const rawPath of Object.keys(bundle.rawLayers).sort((a, b) => a.localeCompare(b))) {
      if (rawPath.startsWith('CustomSwap/') || seen.has(rawPath)) continue;
      const parsed = parseLayerNomenclature(rawPath);
      const isForearmOrArm = parsed.role === 'forearm' || parsed.role === 'arm';
      const sideMatches =
        !parsed.side ||
        parsed.side === 'center' ||
        (context.side === 'Left'
          ? parsed.side === 'left' || parsed.side === 'near'
          : parsed.side === 'right' || parsed.side === 'far');
      const isSuggested = parsed.role === 'forearm' && sideMatches;
      if (!showAll && !isForearmOrArm) continue;
      if (!showAll && !isSuggested && parsed.role !== 'forearm') continue;
      seen.add(rawPath);
      list.push({
        path: rawPath,
        name: bundle.rawLayers[rawPath]?.name || rawPath.split('/').pop() || rawPath,
        thumbUrl: computedThumbnails[rawPath],
        hint: formatParsedTokensLabel(parsed) || rawPath,
        isSuggested,
      });
    }

    return list;
  }, [context, bundle.capabilities, bundle.nodes, bundle.rawLayers, computedThumbnails, showAll]);

  const visibleCandidates = useMemo(() => {
    const base = showAll
      ? forearmCandidates
      : forearmCandidates.filter((c) => c.isSuggested);
    const effectiveBase = base.length > 0 || showAll ? base : forearmCandidates;
    const q = search.trim().toLowerCase();
    if (!q) return effectiveBase;
    return effectiveBase.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.path.toLowerCase().includes(q) ||
        c.hint.toLowerCase().includes(q)
    );
  }, [forearmCandidates, showAll, search]);

  if (!context) return null;

  const sideEs = context.side === 'Right' ? 'Brazo Derecho' : 'Brazo Izquierdo';
  const passEs = context.pass === 'Behind' ? 'Under (Detrás)' : 'Over (Delante)';
  const upperLeaf = context.upperArmPath.split('/').pop() || context.upperAngleLabel;

  const handleSelectForearm = (cand: { path: string; name: string }) => {
    setSelectedForearmPath(cand.path);
    const defaultLabel = `${upperLeaf} + ${cand.name}`;
    setPoseLabel(defaultLabel);
    if (!elbowTouched) {
      setElbowOrder(getSuggestedElbowOrder(defaultLabel, cand.path, defaultLabel));
    }
  };

  const handlePickPng = (f: File | undefined) => {
    if (!f) return;
    setPngFile(f);
    const cleanFile = f.name.replace(/\.[^.]+$/, '');
    const defaultLabel = `${upperLeaf} + ${cleanFile}`;
    if (!poseLabel.trim()) {
      setPoseLabel(defaultLabel);
    }
    if (!elbowTouched) {
      setElbowOrder(getSuggestedElbowOrder(defaultLabel, cleanFile, defaultLabel));
    }
  };

  const handleSubmit = async () => {
    const cleanLabel = poseLabel.trim();
    if (!cleanLabel) return;
    if (mode === 'psd') {
      if (!selectedForearmPath) return;
      onCreatePsdCombination({
        context,
        label: cleanLabel,
        forearmPath: selectedForearmPath,
        elbowOrder,
      });
      onClose();
      return;
    }
    if (!pngFile) return;
    setSubmitting(true);
    try {
      await onCreatePngCombination({
        context,
        label: cleanLabel,
        file: pngFile,
        elbowOrder,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-md-scrim backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-md-surface-high border border-md-outline-variant rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-md-outline-variant flex items-start justify-between gap-3 bg-md-surface-container">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-md-on-surface truncate">
              Añadir Pose bajo Upper-Arm {upperLeaf}
            </h2>
            <p className="text-[11px] text-md-primary mt-0.5 truncate">
              {sideEs} · {passEs}
            </p>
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

        {/* Mode Tabs */}
        <div className="px-4 pt-2.5 border-b border-md-outline-variant flex items-center gap-2 bg-md-surface-low">
          <button
            type="button"
            onClick={() => setMode('psd')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              mode === 'psd'
                ? 'border-md-primary text-md-on-surface'
                : 'border-transparent text-md-on-surface-variant hover:text-md-on-surface'
            }`}
          >
            Combinar Forearm del PSD
          </button>
          <button
            type="button"
            onClick={() => setMode('png')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              mode === 'png'
                ? 'border-emerald-600 dark:border-emerald-500 text-emerald-800 dark:text-emerald-200'
                : 'border-transparent text-md-on-surface-variant hover:text-md-on-surface'
            }`}
          >
            Subir PNG de Forearm
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto studio-scroll flex-1">
          {mode === 'psd' ? (
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-md-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar antebrazo (Fore-Arm) del PSD..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface placeholder:text-md-on-surface-variant/60 focus:outline-none focus:border-md-primary"
                />
              </div>

              <div className="max-h-56 overflow-y-auto studio-scroll grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1 border border-md-outline-variant rounded-xl bg-md-surface-lowest">
                {visibleCandidates.length === 0 ? (
                  <div className="col-span-full py-6 text-center text-xs text-md-on-surface-variant">
                    No se encontraron antebrazos con ese filtro.
                  </div>
                ) : (
                  visibleCandidates.map((cand) => {
                    const active = selectedForearmPath === cand.path;
                    return (
                      <button
                        key={cand.path}
                        type="button"
                        onClick={() => handleSelectForearm(cand)}
                        className={`flex items-center gap-2 p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-md-secondary-container border-md-primary/50 text-md-on-secondary-container'
                            : 'bg-md-surface-container border-md-outline-variant hover:bg-md-surface-highest text-md-on-surface'
                        }`}
                      >
                        <div className="w-9 h-9 rounded-md bg-md-surface-lowest border border-md-outline-variant flex items-center justify-center overflow-hidden shrink-0">
                          {cand.thumbUrl ? (
                            <img
                              src={cand.thumbUrl}
                              alt={cand.name}
                              className="max-w-full max-h-full object-contain"
                            />
                          ) : (
                            <FileImage className="w-4 h-4 text-md-on-surface-variant" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] font-medium truncate">
                              {cand.name}
                            </span>
                            {active && <Check className="w-3 h-3 text-md-primary shrink-0" />}
                          </div>
                          <div className="text-[10px] text-md-on-surface-variant truncate">
                            {cand.hint}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-[11px] text-md-on-surface-variant cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showAll}
                  onChange={(e) => setShowAll(e.target.checked)}
                  className="rounded border-md-outline bg-md-surface-lowest accent-md-primary"
                />
                <span>Ver todas las capas del PSD ({forearmCandidates.length})</span>
              </label>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-2.5 rounded-lg border border-amber-600/35 dark:border-amber-500/35 bg-amber-500/12 text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
                <span className="font-semibold">Importante:</span> El PNG que subas se guarda dentro de este personaje en tu biblioteca local (no modifica tu archivo <span className="font-mono">.psd</span>).
              </div>

              <input
                ref={pngInputRef}
                type="file"
                accept="image/png,image/webp,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  handlePickPng(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => pngInputRef.current?.click()}
                className="w-full py-5 px-4 rounded-xl border-2 border-dashed border-md-outline-variant hover:border-emerald-600/60 dark:hover:border-emerald-500/60 bg-md-surface-lowest flex items-center justify-center gap-3 cursor-pointer transition-colors"
              >
                {pngPreviewUrl ? (
                  <img
                    src={pngPreviewUrl}
                    alt={pngFile?.name || 'PNG'}
                    className="w-12 h-12 object-contain rounded-lg bg-md-surface-container border border-md-outline-variant"
                  />
                ) : (
                  <Upload className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                )}
                <div className="text-left">
                  <div className="text-xs font-medium text-md-on-surface">
                    {pngFile ? pngFile.name : 'Seleccionar PNG de Forearm…'}
                  </div>
                  <div className="text-[10px] text-md-on-surface-variant">
                    Se posicionará listo para ajustar codo y transformaciones por vista
                  </div>
                </div>
              </button>
            </div>
          )}

          {/* Pose Name & Elbow Order */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-md-outline-variant">
            <label className="space-y-1">
              <span className="text-[11px] text-md-on-surface-variant block">
                Nombre de la nueva pose
              </span>
              <input
                type="text"
                value={poseLabel}
                onChange={(e) => setPoseLabel(e.target.value)}
                placeholder={`Ej. ${upperLeaf} + Forearm 75°`}
                className="w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
              />
            </label>

            <div className="space-y-1">
              <span className="text-[11px] text-md-on-surface-variant block">
                Orden del codo (por pose)
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setElbowTouched(true);
                    setElbowOrder('forearm_over_upper');
                  }}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                    elbowOrder === 'forearm_over_upper'
                      ? 'bg-md-secondary-container border-md-primary/50 text-md-on-secondary-container'
                      : 'bg-md-surface-lowest border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface'
                  }`}
                >
                  Antebrazo encima
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setElbowTouched(true);
                    setElbowOrder('upper_over_forearm');
                  }}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                    elbowOrder === 'upper_over_forearm'
                      ? 'bg-amber-500/20 border-amber-600/45 dark:border-amber-500/50 text-amber-800 dark:text-amber-200'
                      : 'bg-md-surface-lowest border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface'
                  }`}
                >
                  Brazo sup. encima
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-md-outline-variant bg-md-surface-container flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs rounded-lg border border-md-outline-variant text-md-on-surface-variant hover:bg-md-surface-highest cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={
              submitting ||
              !poseLabel.trim() ||
              (mode === 'psd' ? !selectedForearmPath : !pngFile)
            }
            onClick={handleSubmit}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 disabled:opacity-40 text-md-on-primary cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {submitting ? 'Creando…' : 'Crear pose combinada'}
          </button>
        </div>
      </div>
    </div>
  );
}
