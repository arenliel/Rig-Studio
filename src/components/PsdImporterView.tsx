import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileUp,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useMemo, useRef, useState, type DragEvent } from 'react';
import {
  buildPsdFolderChecklistText,
  isBlueprintItemDetected,
  PSD_BLUEPRINT_TIERS,
} from '../rig/psdBlueprint';
import {
  importPsdFile,
  rebuildBundleWithCustomSlotMap,
  type PsdImportResult,
} from '../rig/psdImporter';
import { getCanonicalSlots } from '../rig/rigLoader';
import type { RigAssetBundle } from '../types/rig';

interface PsdImporterViewProps {
  bundle: RigAssetBundle;
  defaultBundle: RigAssetBundle | null;
  lastImport: PsdImportResult | null;
  onImportComplete: (result: PsdImportResult) => void;
  onUpdateSlotMap: (newBundle: RigAssetBundle, newSlotMap: Record<string, string>) => void;
  onRestoreDefaultAren: () => void;
  onReturnToStudio: () => void;
}

const FILTER_CATEGORIES = [
  'Todas',
  'Cabeza 3/4',
  'Cabeza Frontal (0)',
  'Perfil 90° (Opcional)',
  'Espalda 3/4 (Opcional)',
  'Espalda 0 (Opcional)',
  'Cuerpo',
  'Brazos, Manos y Reacciones',
] as const;

export function PsdImporterView({
  bundle,
  defaultBundle,
  lastImport,
  onImportComplete,
  onUpdateSlotMap,
  onRestoreDefaultAren,
  onReturnToStudio,
}: PsdImporterViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState<string>('Todas');
  const [fallbackToBase, setFallbackToBase] = useState(true);
  const [showBlueprint, setShowBlueprint] = useState(false);
  const [copiedTree, setCopiedTree] = useState(false);

  const rawPaths = useMemo(
    () => Object.keys(bundle.rawLayers).sort((a, b) => a.localeCompare(b)),
    [bundle.rawLayers]
  );

  const canonicalSlots = useMemo(
    () => getCanonicalSlots(bundle.centerOffsetX),
    [bundle.centerOffsetX]
  );

  const filteredSlots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return canonicalSlots.filter((s) => {
      if (filterCat !== 'Todas' && s.category !== filterCat) return false;
      if (!q) return true;
      const mapped = bundle.slotMap[s.internalPath] || '';
      return (
        s.label.toLowerCase().includes(q) ||
        s.internalPath.toLowerCase().includes(q) ||
        mapped.toLowerCase().includes(q)
      );
    });
  }, [canonicalSlots, filterCat, search, bundle.slotMap]);

  const coreSlots = useMemo(
    () => canonicalSlots.filter((s) => !s.optional),
    [canonicalSlots]
  );

  const matchedCoreCount = useMemo(
    () =>
      coreSlots.filter((s) => {
        const mapped = bundle.slotMap[s.internalPath];
        return Boolean(mapped && bundle.rawLayers[mapped]);
      }).length,
    [coreSlots, bundle.slotMap, bundle.rawLayers]
  );

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.psd')) {
      setError('Por favor selecciona un archivo con extensión .psd.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const result = await importPsdFile(
        file,
        bundle,
        fallbackToBase ? defaultBundle : null
      );
      onImportComplete(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al procesar el archivo PSD.');
    } finally {
      setLoading(false);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files?.[0]);
  };

  const handleRemapChange = (internalPath: string, newRawPath: string) => {
    const nextMap = { ...bundle.slotMap };
    if (newRawPath === '') {
      delete nextMap[internalPath];
    } else {
      nextMap[internalPath] = newRawPath;
    }
    const rebuilt = rebuildBundleWithCustomSlotMap(bundle, nextMap);
    onUpdateSlotMap(rebuilt, nextMap);
  };

  const handleCopyBlueprint = async () => {
    await navigator.clipboard.writeText(buildPsdFolderChecklistText());
    setCopiedTree(true);
    setTimeout(() => setCopiedTree(false), 1800);
  };

  const detectedExtraCount =
    (bundle.capabilities.hasProfile ? 1 : 0) +
    (bundle.capabilities.hasBack34 ? 1 : 0) +
    (bundle.capabilities.hasBack0 ? 1 : 0) +
    (bundle.capabilities.hasSplitArmsRight || bundle.capabilities.hasSplitArmsLeft ? 1 : 0) +
    (bundle.capabilities.handsRight.length > 0 || bundle.capabilities.handsLeft.length > 0 ? 1 : 0) +
    (bundle.capabilities.reactions.length > 0 ? 1 : 0) +
    bundle.capabilities.armPosesRight.filter((a) => a.isExtra).length +
    bundle.capabilities.armPosesLeft.filter((a) => a.isExtra).length;

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            Importar PSD, Orden Z y Estructura del Rig
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Lee automáticamente el orden Z real del PSD, descubre poses nuevas de brazo, manos divididas, reacciones y vistas Perfil/Espalda si existen en tu archivo.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {bundle.isPsd && (
            <button
              type="button"
              onClick={onRestoreDefaultAren}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Volver a Aren base
            </button>
          )}
          <button
            type="button"
            onClick={onReturnToStudio}
            className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            Ver en el Estudio
          </button>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`rounded-lg border border-dashed p-6 transition-colors flex flex-col sm:flex-row items-center justify-between gap-4 ${
          dragging
            ? 'border-blue-400 bg-blue-500/10'
            : 'border-slate-700 bg-[#141C2B]'
        }`}
      >
        <div className="space-y-1 text-center sm:text-left">
          <div className="text-sm font-semibold text-slate-100">
            {loading
              ? 'Extrayendo capas, orden Z y capacidades del .psd…'
              : 'Arrastra aquí tu archivo .psd actualizado'}
          </div>
          <p className="text-xs text-slate-400">
            Procesamiento local en navegador · Fuente:{' '}
            <span className="text-slate-200 font-medium">{bundle.sourceName}</span> · Lienzo{' '}
            <span className="font-mono tabular-nums text-slate-300">
              {bundle.canvasWidth}×{bundle.canvasHeight}px
            </span>
          </p>
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={fallbackToBase}
              onChange={(e) => setFallbackToBase(e.target.checked)}
              className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
            />
            Conservar capas base de Aren en slots no incluidos en el PSD
          </label>
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".psd"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileUp className="w-4 h-4" />
            {loading ? 'Leyendo PSD…' : 'Seleccionar archivo .psd'}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 p-3 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-lg bg-[#141C2B] border border-slate-800">
          <div className="text-[11px] text-slate-400">Slots base del rig emparejados</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-100 mt-0.5">
            {matchedCoreCount} / {coreSlots.length}
          </div>
        </div>
        <div className="p-3.5 rounded-lg bg-[#141C2B] border border-slate-800">
          <div className="text-[11px] text-slate-400">Capas indexadas con orden Z</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-100 mt-0.5">
            {rawPaths.length}
          </div>
        </div>
        <div className="p-3.5 rounded-lg bg-[#141C2B] border border-slate-800">
          <div className="text-[11px] text-slate-400">Capacidades extra detectadas</div>
          <div className="text-xs font-medium text-slate-200 mt-1.5">
            {detectedExtraCount > 0
              ? `${detectedExtraCount} módulo(s) extra activos desde PSD`
              : lastImport
                ? `PSD cargado (${lastImport.fileName})`
                : 'Aren Base · Listo para ampliar vía PSD'}
          </div>
        </div>
      </div>

      {/* Collapsible PSD Structure & Economy Guide */}
      <div className="bg-[#141C2B] border border-slate-800 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setShowBlueprint((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-4 h-4 text-blue-400 shrink-0" />
            <div>
              <div className="text-xs font-semibold text-slate-100">
                Guía de Estructura y Etiquetas PSD (Criterio de Animador y Rigger 2D)
              </div>
              <div className="text-[11px] text-slate-400">
                Qué carpetas y nombres dibujar en Photoshop para activar brazos divididos, reacciones y vistas Perfil / Espalda con el mínimo de dibujos
              </div>
            </div>
          </div>
          {showBlueprint ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {showBlueprint && (
          <div className="p-4 pt-2 border-t border-slate-800 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-300">
                Si una carpeta opcional no existe en tu PSD, el programa trabaja limpio con lo que sí tiene. Cuando la dibujas con esta ruta exacta, se activa sola:
              </p>
              <button
                type="button"
                onClick={handleCopyBlueprint}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer shrink-0"
              >
                {copiedTree ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedTree ? 'Árbol Copiado' : 'Copiar Árbol de Carpetas'}
              </button>
            </div>

            {PSD_BLUEPRINT_TIERS.map((tier) => (
              <div key={tier.id} className="space-y-2">
                <div>
                  <h3 className="text-xs font-semibold text-blue-300">{tier.title}</h3>
                  <p className="text-[11px] text-slate-400">{tier.summary}</p>
                </div>
                <div className="divide-y divide-slate-800/70 border border-slate-800 rounded-md bg-[#0F172A]/60">
                  {tier.items.map((item) => {
                    const detected = isBlueprintItemDetected(item, bundle);
                    return (
                      <div
                        key={item.path}
                        className="p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="font-mono text-[11px] text-slate-100">{item.path}</div>
                          <div className="text-[11px] text-slate-300">{item.purpose}</div>
                          <div className="text-[11px] text-slate-400">
                            Economía 2D: {item.economyTip}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                            detected ? 'text-emerald-400' : 'text-slate-500'
                          }`}
                        >
                          {detected ? 'Detectado en activo' : 'Opcional (no incluido)'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Layer Remapper Table */}
      <div className="bg-[#141C2B] border border-slate-800 rounded-lg overflow-hidden">
        <div className="p-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCat(cat)}
                className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                  filterCat === cat
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar slot o ruta PSD..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#0F172A] border border-slate-700/70 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-[#0F172A]/50">
                <th className="py-2.5 px-3 font-medium">Slot del Rig</th>
                <th className="py-2.5 px-3 font-medium">Estado / Z</th>
                <th className="py-2.5 px-3 font-medium">Capa PSD / Origen Asignado</th>
                <th className="py-2.5 px-3 font-medium text-right">Dimensiones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {filteredSlots.map((slot) => {
                const mapped = bundle.slotMap[slot.internalPath] || '';
                const layerMeta = mapped ? bundle.rawLayers[mapped] : undefined;
                const ok = Boolean(layerMeta);
                const isFromPsd = !lastImport || lastImport.psdOnlyPaths.includes(mapped);
                return (
                  <tr key={slot.internalPath} className="hover:bg-slate-800/30">
                    <td className="py-2 px-3">
                      <div className="font-medium text-slate-200">{slot.label}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {slot.internalPath}
                      </div>
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {ok ? (
                        isFromPsd ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400 text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {lastImport ? `PSD (Z:${layerMeta?.zIndex})` : `Activa (Z:${layerMeta?.zIndex})`}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-blue-300 text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Respaldo Aren
                          </span>
                        )
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] ${
                            slot.optional ? 'text-slate-500' : 'text-amber-400'
                          }`}
                        >
                          {!slot.optional && <AlertTriangle className="w-3.5 h-3.5" />}
                          {slot.optional ? 'Opcional (no en PSD)' : 'Sin asignar'}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <select
                        value={mapped}
                        onChange={(e) => handleRemapChange(slot.internalPath, e.target.value)}
                        className="w-full max-w-md px-2 py-1 text-xs font-mono bg-[#0F172A] border border-slate-700/70 rounded text-slate-200 focus:outline-none focus:border-blue-500"
                      >
                        <option value="">-- Sin capa asignada --</option>
                        {rawPaths.map((rp) => (
                          <option key={rp} value={rp}>
                            {rp}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {layerMeta ? `${layerMeta.w}×${layerMeta.h}px` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
