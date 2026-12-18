import { Copy, Pencil, RotateCcw, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_EXPRESSION, formatMouthLabel, HEAD_ANGLE_LABELS, RIG_CONSTANTS } from '../rig/defaultProfiles';
import { getCameraViewsForBundle, paintRigThumbnail } from '../rig/renderer';
import {
  GESTURE_CATEGORIES,
  GESTURE_CATEGORY_LABEL,
  GESTURE_DYNAMIC_LABELS,
  gestureToExpressionPatch,
  type GestureAction,
  type GestureCategory,
  type GestureEntryDynamic,
} from '../rig/sceneDirector';
import type {
  BrowState,
  ExpressionState,
  EyeState,
  HeadAngle,
  MouthChartId,
  RigAssetBundle,
  RigPoseProfile,
} from '../types/rig';

interface ExpressionMatrixViewProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  currentExpr: ExpressionState;
  expressionLibrary: GestureAction[];
  onSelectPatch: (patch: Partial<ExpressionState>) => void;
  onOpenLibraryItemInStudio: (item: GestureAction) => void;
  onUpsertLibraryItem: (item: GestureAction) => void;
  onDuplicateLibraryItem: (item: GestureAction) => void;
  onDeleteLibraryItem: (id: string) => void;
  onResetDefaultLibrary: () => void;
}

interface ThumbTileProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  patch: Partial<ExpressionState>;
  crop: { x: number; y: number; w: number; h: number };
  label: string;
  sub?: string;
  onClick: () => void;
}

function ThumbTile({
  bundle,
  profile,
  patch,
  crop,
  label,
  sub,
  onClick,
}: ThumbTileProps) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const merged: ExpressionState = {
      ...DEFAULT_EXPRESSION,
      ang: 'q3',
      yaw: 0,
      pitch: 0,
      bodyTurn: 0,
      ...patch,
    };
    paintRigThumbnail(cv, bundle, merged, profile, crop, 160);
  }, [bundle, profile, patch, crop]);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col items-stretch text-left bg-[#141C2B] hover:bg-[#1E293B] border border-slate-800 hover:border-blue-500/60 rounded-lg overflow-hidden transition-colors cursor-pointer"
    >
      <div className="stage-checker w-full aspect-[4/3] flex items-center justify-center overflow-hidden p-1.5">
        <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
      </div>
      <div className="px-2.5 py-2 border-t border-slate-800/80">
        <div className="text-xs font-medium text-slate-200 group-hover:text-white truncate">
          {label}
        </div>
        {sub && (
          <div className="text-[11px] text-slate-400 font-mono truncate mt-0.5">{sub}</div>
        )}
      </div>
    </button>
  );
}

interface LibraryCardProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  item: GestureAction;
  previewAng: HeadAngle;
  previewFraming: 'face' | 'bust';
  onOpenInStudio: () => void;
  onDuplicate: () => void;
  onEditMeta: () => void;
  onDelete?: () => void;
}

function LibraryShowcaseCard({
  bundle,
  profile,
  item,
  previewAng,
  previewFraming,
  onOpenInStudio,
  onDuplicate,
  onEditMeta,
  onDelete,
}: LibraryCardProps) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);

  const crop = useMemo(() => {
    if (bundle.rigDefinition.rigMode === 'aren_legacy') {
      const shift = previewAng === 'fr' ? 70 : 0;
      if (previewFraming === 'bust') {
        return { x: 80 + shift * 0.4, y: 105, w: 780, h: 720 };
      }
      return { x: 385 + shift, y: 215, w: 230, h: 245 };
    }
    const views = getCameraViewsForBundle(bundle);
    return previewFraming === 'bust' ? views.bust : views.face;
  }, [bundle, previewAng, previewFraming]);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const exprPatch = gestureToExpressionPatch(item, bundle.capabilities);
    const merged: ExpressionState = {
      ...DEFAULT_EXPRESSION,
      ...exprPatch,
      ang: previewAng,
    };
    paintRigThumbnail(cv, bundle, merged, profile, crop, 190);
  }, [bundle, profile, item, previewAng, crop]);

  return (
    <div className="flex flex-col bg-[#141C2B] border border-slate-800 hover:border-slate-700 rounded-lg overflow-hidden transition-colors">
      <button
        type="button"
        onClick={onOpenInStudio}
        title="Clic para abrir y esculpir esta variante en Estudio"
        className="group text-left cursor-pointer"
      >
        <div className="stage-checker w-full aspect-[4/3] flex items-center justify-center overflow-hidden p-2">
          <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
        </div>
        <div className="px-3 pt-2.5 pb-2 border-t border-slate-800/80 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-100 group-hover:text-blue-300 truncate">
              {item.name}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {GESTURE_CATEGORY_LABEL[item.category]} · {item.patch.mouthChart} ·{' '}
            {GESTURE_DYNAMIC_LABELS[item.entryDynamic]}
          </div>
          <p className="text-[11px] text-slate-400/90 line-clamp-1">{item.description}</p>
        </div>
      </button>

      <div className="mt-auto px-2 py-1.5 border-t border-slate-800/80 bg-[#0F172A]/60 flex items-center gap-1">
        <button
          type="button"
          onClick={onOpenInStudio}
          className="flex-1 py-1 px-2 text-[11px] font-medium rounded bg-blue-600/15 hover:bg-blue-600/25 text-blue-200 flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3 h-3" />
          Estudio
        </button>
        <button
          type="button"
          onClick={onDuplicate}
          title="Duplicar como nueva variante"
          className="py-1 px-2 text-[11px] rounded hover:bg-slate-800 text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Copy className="w-3 h-3" />
          Variante
        </button>
        <button
          type="button"
          onClick={onEditMeta}
          title="Editar nombre, categoría o descripción"
          className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 cursor-pointer"
        >
          <Pencil className="w-3 h-3" />
        </button>
        {onDelete && !item.isBuiltIn && (
          <button
            type="button"
            onClick={onDelete}
            title="Eliminar variante personalizada"
            className="p-1.5 rounded hover:bg-red-500/15 text-red-300/80 hover:text-red-200 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
}

export function ExpressionMatrixView({
  bundle,
  profile,
  currentExpr,
  expressionLibrary,
  onSelectPatch,
  onOpenLibraryItemInStudio,
  onUpsertLibraryItem,
  onDuplicateLibraryItem,
  onDeleteLibraryItem,
  onResetDefaultLibrary,
}: ExpressionMatrixViewProps) {
  const [tab, setTab] = useState<'library' | 'mouths' | 'eyes' | 'brows' | 'turn'>('library');
  const [catFilter, setCatFilter] = useState<'all' | GestureCategory>('all');
  const [searchText, setSearchText] = useState('');
  const [previewAng, setPreviewAng] = useState<HeadAngle>(currentExpr.ang);
  const [previewFraming, setPreviewFraming] = useState<'face' | 'bust'>('face');
  const [editingMeta, setEditingMeta] = useState<GestureAction | null>(null);

  const caps = bundle.capabilities;
  const eyeOptions =
    caps.eyeStates.length > 0
      ? caps.eyeStates
      : bundle.rigDefinition.rigMode === 'aren_legacy'
        ? [...RIG_CONSTANTS.eyes]
        : [];
  const browOptions =
    caps.browStates.length > 0
      ? caps.browStates
      : bundle.rigDefinition.rigMode === 'aren_legacy'
        ? [...RIG_CONSTANTS.brows]
        : [];
  const restOptions =
    caps.restingMouths.length > 0
      ? caps.restingMouths
      : bundle.rigDefinition.rigMode === 'aren_legacy'
        ? [...RIG_CONSTANTS.restingMouths]
        : [];
  const letterOptions =
    caps.mouthLetters.length > 0
      ? caps.mouthLetters
      : bundle.rigDefinition.rigMode === 'aren_legacy'
        ? [...RIG_CONSTANTS.letters]
        : [];

  const ang = currentExpr.ang;
  const dynamicViews = useMemo(() => getCameraViewsForBundle(bundle), [bundle]);
  const isLegacy = bundle.rigDefinition.rigMode === 'aren_legacy';
  const shift = ang === 'fr' ? 82 : 0;

  const FACE_CROP = isLegacy
    ? { x: 395 + shift, y: 235, w: 190, h: 210 }
    : {
        x: Math.round(dynamicViews.face.x + dynamicViews.face.w * 0.16),
        y: Math.round(dynamicViews.face.y + dynamicViews.face.h * 0.25),
        w: Math.round(dynamicViews.face.w * 0.68),
        h: Math.round(dynamicViews.face.h * 0.68),
      };
  const EYE_CROP = isLegacy
    ? { x: 405 + shift, y: 280, w: 175, h: 80 }
    : {
        x: Math.round(dynamicViews.face.x + dynamicViews.face.w * 0.18),
        y: Math.round(dynamicViews.face.y + dynamicViews.face.h * 0.38),
        w: Math.round(dynamicViews.face.w * 0.64),
        h: Math.round(dynamicViews.face.h * 0.3),
      };
  const BROW_CROP = isLegacy
    ? { x: 405 + shift, y: 240, w: 175, h: 110 }
    : {
        x: Math.round(dynamicViews.face.x + dynamicViews.face.w * 0.18),
        y: Math.round(dynamicViews.face.y + dynamicViews.face.h * 0.28),
        w: Math.round(dynamicViews.face.w * 0.64),
        h: Math.round(dynamicViews.face.h * 0.36),
      };
  const HEAD_CROP = isLegacy
    ? { x: 320 + shift * 0.4, y: 100, w: 420, h: 410 }
    : dynamicViews.head;

  const availableAngles = useMemo<HeadAngle[]>(() => {
    const list: HeadAngle[] = ['q3', 'fr'];
    if (bundle.capabilities.hasProfile) list.push('profile');
    if (bundle.capabilities.hasBack34) list.push('back34');
    if (bundle.capabilities.hasBack0) list.push('back0');
    return list;
  }, [bundle.capabilities]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<GestureCategory, number>();
    for (const item of expressionLibrary) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    return counts;
  }, [expressionLibrary]);

  const filteredLibrary = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return expressionLibrary.filter((item) => {
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        GESTURE_CATEGORY_LABEL[item.category].toLowerCase().includes(q)
      );
    });
  }, [expressionLibrary, catFilter, searchText]);

  const saveMetaEdits = () => {
    if (!editingMeta) return;
    onUpsertLibraryItem({
      ...editingMeta,
      name: editingMeta.name.trim() || 'Expresión sin título',
      description: editingMeta.description.trim() || 'Variante de expresión.',
    });
    setEditingMeta(null);
  };

  return (
    <div className="max-w-[1320px] mx-auto px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            Showcase de Expresiones y Rig Facial
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Explora todas las variantes por categoría, compáralas o ábrelas en Estudio para esculpir y guardar nuevas versiones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#141C2B] border border-slate-800 rounded-md">
          {(
            [
              ['library', `Biblioteca (${expressionLibrary.length})`],
              ['mouths', 'Bocas'],
              ...(eyeOptions.length > 0 ? ([['eyes', `Ojos (${eyeOptions.length})`]] as const) : []),
              ...(browOptions.length > 0 ? ([['brows', `Cejas (${browOptions.length})`]] as const) : []),
              ['turn', 'Prueba −1 / 0 / +1'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                tab === id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {tab === 'library' && (
        <div className="space-y-4">
          {/* Toolbar: Search + View Preview + Framing + Reset */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar variante (ej. enojo, smirk, duda)…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#141C2B] border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-0.5 bg-[#141C2B] border border-slate-800 rounded-md">
                {availableAngles.map((angOpt) => (
                  <button
                    key={angOpt}
                    type="button"
                    onClick={() => setPreviewAng(angOpt)}
                    className={`px-2 py-1 text-[11px] rounded cursor-pointer whitespace-nowrap ${
                      previewAng === angOpt
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {HEAD_ANGLE_LABELS[angOpt]}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-[#141C2B] border border-slate-800 rounded-md">
                {(
                  [
                    ['face', 'Cara'],
                    ['bust', 'Busto + Brazos'],
                  ] as const
                ).map(([fId, fLbl]) => (
                  <button
                    key={fId}
                    type="button"
                    onClick={() => setPreviewFraming(fId)}
                    className={`px-2 py-1 text-[11px] rounded cursor-pointer whitespace-nowrap ${
                      previewFraming === fId
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {fLbl}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onResetDefaultLibrary}
                className="px-2.5 py-1.5 text-[11px] rounded border border-slate-800 bg-[#141C2B] hover:bg-slate-800 text-slate-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                title="Restaurar expresiones base sin borrar tus variantes personalizadas"
              >
                <RotateCcw className="w-3 h-3" />
                Restaurar base
              </button>
            </div>
          </div>

          {/* Category Filter Ribbon */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCatFilter('all')}
              className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                catFilter === 'all'
                  ? 'border-blue-500 bg-blue-600/20 text-blue-100 font-medium'
                  : 'border-slate-800 bg-[#141C2B] text-slate-400 hover:text-slate-100'
              }`}
            >
              Todas ({expressionLibrary.length})
            </button>
            {GESTURE_CATEGORIES.filter((c) => (categoryCounts.get(c.id) ?? 0) > 0).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatFilter(cat.id)}
                className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  catFilter === cat.id
                    ? 'border-blue-500 bg-blue-600/20 text-blue-100 font-medium'
                    : 'border-slate-800 bg-[#141C2B] text-slate-400 hover:text-slate-100'
                }`}
              >
                {cat.label} ({categoryCounts.get(cat.id) ?? 0})
              </button>
            ))}
          </div>

          {/* Inline Metadata Editor when editing a card */}
          {editingMeta && (
            <div className="p-4 rounded-lg border border-blue-500/40 bg-[#141C2B] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-100">
                  Editar Variante de Biblioteca: {editingMeta.name}
                </div>
                <button
                  type="button"
                  onClick={() => setEditingMeta(null)}
                  className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Nombre</span>
                  <input
                    type="text"
                    value={editingMeta.name}
                    onChange={(e) =>
                      setEditingMeta((prev) => (prev ? { ...prev, name: e.target.value } : null))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Categoría</span>
                  <select
                    value={editingMeta.category}
                    onChange={(e) =>
                      setEditingMeta((prev) =>
                        prev ? { ...prev, category: e.target.value as GestureCategory } : null
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                  >
                    {GESTURE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Mouth Chart</span>
                  <select
                    value={editingMeta.patch.mouthChart}
                    onChange={(e) =>
                      setEditingMeta((prev) =>
                        prev
                          ? {
                              ...prev,
                              patch: {
                                ...prev.patch,
                                mouthChart: e.target.value as MouthChartId,
                              },
                            }
                          : null
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                  >
                    {bundle.capabilities.mouthCharts.map((mc) => (
                      <option key={mc} value={mc}>
                        {mc}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Dinámica de entrada</span>
                  <select
                    value={editingMeta.entryDynamic}
                    onChange={(e) =>
                      setEditingMeta((prev) =>
                        prev
                          ? {
                              ...prev,
                              entryDynamic: e.target.value as GestureEntryDynamic,
                            }
                          : null
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                  >
                    {(Object.keys(GESTURE_DYNAMIC_LABELS) as GestureEntryDynamic[]).map((d) => (
                      <option key={d} value={d}>
                        {GESTURE_DYNAMIC_LABELS[d]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={editingMeta.description}
                  onChange={(e) =>
                    setEditingMeta((prev) =>
                      prev ? { ...prev, description: e.target.value } : null
                    )
                  }
                  placeholder="Descripción breve de la expresión…"
                  className="flex-1 min-w-[240px] px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      saveMetaEdits();
                      onOpenLibraryItemInStudio(editingMeta);
                    }}
                    className="px-3 py-1.5 text-xs rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer"
                  >
                    Guardar y abrir en Estudio
                  </button>
                  <button
                    type="button"
                    onClick={saveMetaEdits}
                    className="px-3.5 py-1.5 text-xs font-medium rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                  >
                    Guardar cambios
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Grid of Variants */}
          {filteredLibrary.length === 0 ? (
            <div className="p-8 text-center rounded-lg border border-slate-800 bg-[#141C2B] text-xs text-slate-400">
              No hay variantes en esta categoría o búsqueda. Abre Estudio para esculpir una nueva expresión y pulsa "Guardar variante".
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredLibrary.map((item) => (
                <LibraryShowcaseCard
                  key={item.id}
                  bundle={bundle}
                  profile={profile}
                  item={item}
                  previewAng={previewAng}
                  previewFraming={previewFraming}
                  onOpenInStudio={() => onOpenLibraryItemInStudio(item)}
                  onDuplicate={() => onDuplicateLibraryItem(item)}
                  onEditMeta={() =>
                    setEditingMeta({
                      ...item,
                      patch: {
                        ...item.patch,
                        reactions: item.patch.reactions ? { ...item.patch.reactions } : undefined,
                      },
                    })
                  }
                  onDelete={!item.isBuiltIn ? () => onDeleteLibraryItem(item.id) : undefined}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'mouths' && (
        <div className="space-y-6">
          {restOptions.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-200">
                Bocas en Reposo ({restOptions.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
                {restOptions.map((m) => (
                  <ThumbTile
                    key={m}
                    bundle={bundle}
                    profile={profile}
                    patch={{ ang, mouthMode: 'rest', rest: m }}
                    crop={FACE_CROP}
                    label={formatMouthLabel(m)}
                    onClick={() => onSelectPatch({ mouthMode: 'rest', rest: m })}
                  />
                ))}
              </div>
            </section>
          )}

          {caps.mouthCharts.map((set) => (
            <section key={set} className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-200">
                Fonemas Lip-Sync · {set}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-3">
                {letterOptions.map((letter) => (
                  <ThumbTile
                    key={`${set}-${letter}`}
                    bundle={bundle}
                    profile={profile}
                    patch={{ ang, mouthMode: set, letter }}
                    crop={FACE_CROP}
                    label={`${set} · ${letter}`}
                    sub={RIG_CONSTANTS.sounds[letter]}
                    onClick={() => onSelectPatch({ mouthMode: set, letter })}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {tab === 'eyes' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {eyeOptions.map((eye) => (
            <ThumbTile
              key={eye}
              bundle={bundle}
              profile={profile}
              patch={{ ang, eyeR: eye as EyeState, eyeL: eye as EyeState }}
              crop={EYE_CROP}
              label={eye}
              onClick={() => onSelectPatch({ eyeR: eye as EyeState, eyeL: eye as EyeState })}
            />
          ))}
        </div>
      )}

      {tab === 'brows' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          {browOptions.map((brow) => (
            <ThumbTile
              key={brow}
              bundle={bundle}
              profile={profile}
              patch={{ ang, browR: brow as BrowState, browL: brow as BrowState }}
              crop={BROW_CROP}
              label={brow}
              onClick={() =>
                onSelectPatch({ browR: brow as BrowState, browL: brow as BrowState })
              }
            />
          ))}
        </div>
      )}

      {tab === 'turn' && (
        <div className="space-y-4">
          <p className="text-xs text-slate-400">
            Inspección comparativa de tus poses clave actuales ({HEAD_ANGLE_LABELS[ang]}) con la expresión activa.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {[-1, -0.5, 0, 0.5, 1].map((yVal) => (
              <ThumbTile
                key={yVal}
                bundle={bundle}
                profile={profile}
                patch={{ ...currentExpr, yaw: yVal, pitch: 0 }}
                crop={HEAD_CROP}
                label={`Yaw ${yVal > 0 ? `+${yVal}` : yVal}`}
                sub={yVal === -1 ? 'Extremo −1' : yVal === 1 ? 'Extremo +1' : yVal === 0 ? 'Reposo 0' : 'Interpolado'}
                onClick={() => onSelectPatch({ yaw: yVal, pitch: 0 })}
              />
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[-1, 0, 1].map((pVal) => (
              <ThumbTile
                key={`p-${pVal}`}
                bundle={bundle}
                profile={profile}
                patch={{ ...currentExpr, yaw: 0, pitch: pVal }}
                crop={HEAD_CROP}
                label={`Pitch ${pVal > 0 ? `+${pVal}` : pVal}`}
                sub={pVal === -1 ? 'Mirar arriba' : pVal === 1 ? 'Mirar abajo' : 'Reposo 0'}
                onClick={() => onSelectPatch({ yaw: 0, pitch: pVal })}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
