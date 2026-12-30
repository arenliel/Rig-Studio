import { useEffect, useState } from 'react';
import { BookOpen, Check, Copy, Crosshair, Download, Layers, X } from 'lucide-react';
import { M3SegmentedBar } from './M3Controls';
import { PSD_BLUEPRINT_TIERS, buildPsdFolderChecklistText } from '../rig/psdBlueprint';

interface PsdGuideModalProps {
  open: boolean;
  onClose: () => void;
  onDownloadOfficialPsd: () => void;
}

type GuideTab = 'conventions' | 'anchors' | 'tree';

export function PsdGuideModal({
  open,
  onClose,
  onDownloadOfficialPsd,
}: PsdGuideModalProps) {
  const [tab, setTab] = useState<GuideTab>('conventions');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const treeText = buildPsdFolderChecklistText();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(treeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-md-scrim backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Guía de estructura .PSD"
    >
      <button
        type="button"
        aria-label="Cerrar guía .PSD"
        onClick={onClose}
        className="fixed inset-0 cursor-default"
      />

      <div className="relative z-10 w-full sm:max-w-2xl max-h-[88dvh] bg-md-surface-low border border-md-outline-variant rounded-t-3xl sm:rounded-3xl md-elevation-4 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-md-outline-variant bg-md-surface-lowest flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 text-md-primary shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-semibold text-md-on-surface truncate">
              Guía de estructura .PSD
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDownloadOfficialPsd}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full bg-md-secondary-container text-md-on-secondary-container hover:brightness-95 transition-all cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Plantilla .PSD</span>
              <span className="sm:hidden">Plantilla</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar guía"
              title="Cerrar (Esc)"
              className="w-8 h-8 flex items-center justify-center rounded-full text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-container transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="px-4 sm:px-5 py-2 border-b border-md-outline-variant bg-md-surface-low shrink-0">
          <M3SegmentedBar<GuideTab>
            size="sm"
            value={tab}
            onChange={setTab}
            options={[
              { id: 'conventions', label: 'Convenciones', activeTone: 'primary' },
              { id: 'anchors', label: 'Ref- y Piezas', activeTone: 'tertiary' },
              { id: 'tree', label: 'Árbol de carpetas', activeTone: 'secondary' },
            ]}
          />
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-5 space-y-4">
          {tab === 'conventions' ? (
            <>
              {/* 1-Line Visual Path Formula */}
              <div className="p-3 rounded-2xl bg-md-surface-container space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] text-md-on-surface-variant">
                  <span className="font-medium">Fórmula única de ruta</span>
                  <span className="font-mono">2048×2048 · sRGB</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-md-on-surface">
                  <span className="px-2 py-0.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant">
                    Shared/ o View-*/
                  </span>
                  <span aria-hidden="true" className="text-md-outline">/</span>
                  <span className="px-2 py-0.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant">
                    Rol-Lado-Profundidad
                  </span>
                  <span aria-hidden="true" className="text-md-outline">/</span>
                  <span className="px-2 py-0.5 rounded-lg bg-md-surface-lowest border border-md-outline-variant">
                    Color · Shadow · Line
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-md-on-surface-variant pt-0.5">
                  <span>View-Front</span>
                  <span>View-3Q</span>
                  <span>View-Side</span>
                  <span>View-Back-3Q</span>
                  <span>View-Back-0</span>
                </div>
              </div>

              {/* Anatomical Left vs Right Convention Card */}
              <div className="p-3 rounded-2xl border border-md-outline-variant/80 bg-md-surface-lowest space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-md-on-surface">
                    Qué significa Left vs Right (anatomía del personaje)
                  </span>
                  <span className="text-[10px] font-mono text-md-primary shrink-0">
                    Frontal · Back-0 · Shared/
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="px-2.5 py-2 rounded-xl bg-md-surface-container/60">
                    <span className="font-mono font-semibold text-md-primary">Right</span>
                    <span className="text-md-on-surface-variant">
                      {' '}— Derecha del personaje (lado <strong>izquierdo</strong> en pantalla en vista Frontal).
                    </span>
                  </div>
                  <div className="px-2.5 py-2 rounded-xl bg-md-surface-container/60">
                    <span className="font-mono font-semibold text-md-primary">Left</span>
                    <span className="text-md-on-surface-variant">
                      {' '}— Izquierda del personaje (lado <strong>derecho</strong> en pantalla en vista Frontal).
                    </span>
                  </div>
                </div>
                <div className="text-[11px] text-md-on-surface-variant">
                  Aplica a <span className="font-mono text-md-on-surface">Eye-*</span>,{' '}
                  <span className="font-mono text-md-on-surface">Brow-*</span>,{' '}
                  <span className="font-mono text-md-on-surface">Ear-*</span>,{' '}
                  <span className="font-mono text-md-on-surface">Arm-*</span>,{' '}
                  <span className="font-mono text-md-on-surface">Side-Hair-*</span> y{' '}
                  <span className="font-mono text-md-on-surface">Legs/*</span>. En{' '}
                  <span className="font-mono text-md-on-surface">View-Front</span>, si dibujas un solo lado el rig puede auto-espejar el opuesto.
                </div>
              </div>

              {/* Scannable 4-Row Table: Stacking & Perspective Rules */}
              <div className="rounded-2xl border border-md-outline-variant bg-md-surface-lowest overflow-hidden">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-md-surface-container/60 text-[11px] text-md-on-surface-variant border-b border-md-outline-variant">
                      <th className="text-left font-medium py-2 px-3">Convención</th>
                      <th className="text-left font-medium py-2 px-3">Función</th>
                      <th className="text-left font-medium py-2 px-3">Al espejar</th>
                      <th className="text-left font-medium py-2 px-3">Ejemplo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-md-outline-variant/60 text-[11px]">
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-md-primary whitespace-nowrap">
                        Over / Under
                      </td>
                      <td className="py-2 px-3 text-md-on-surface">
                        Apilado físico respecto a torso o cuello
                      </td>
                      <td className="py-2 px-3 text-md-on-surface-variant whitespace-nowrap">
                        Fijo
                      </td>
                      <td className="py-2 px-3 font-mono text-md-on-surface-variant whitespace-nowrap">
                        Arm-Over, Shirt-Under
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-md-secondary whitespace-nowrap">
                        Front / Mid / Back
                      </td>
                      <td className="py-2 px-3 text-md-on-surface">
                        3 planos Z alrededor del eje (cabello o extras agrupados)
                      </td>
                      <td className="py-2 px-3 text-md-on-surface-variant whitespace-nowrap">
                        Sincronizado
                      </td>
                      <td className="py-2 px-3 font-mono text-md-on-surface-variant whitespace-nowrap">
                        Hair-Over · Middle-Lock · Hair-Under
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-md-tertiary whitespace-nowrap">
                        Near / Far
                      </td>
                      <td className="py-2 px-3 text-md-on-surface">
                        Perspectiva hacia cámara en 3/4 y Espalda 3/4
                      </td>
                      <td className="py-2 px-3 text-md-on-surface-variant whitespace-nowrap">
                        Se invierte
                      </td>
                      <td className="py-2 px-3 font-mono text-md-on-surface-variant whitespace-nowrap">
                        Eye-Near, Ear-Far
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-md-on-surface whitespace-nowrap">
                        Color · Shadow · Line
                      </td>
                      <td className="py-2 px-3 text-md-on-surface">
                        Orden inferior→superior en PS de una misma pieza
                      </td>
                      <td className="py-2 px-3 text-md-on-surface-variant whitespace-nowrap">
                        Unido
                      </td>
                      <td className="py-2 px-3 font-mono text-md-on-surface-variant whitespace-nowrap">
                        Torso/[Color, Shadow, Line]
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          ) : tab === 'anchors' ? (
            <>
              {/* Ref-* Invisible Locator Layers */}
              <div className="p-3.5 rounded-2xl border border-md-outline-variant/80 bg-md-surface-lowest space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-md-on-surface">
                    <Crosshair className="w-3.5 h-3.5 text-md-primary shrink-0" />
                    <span>Capas ancla invisibles <span className="font-mono">Ref-*</span></span>
                  </span>
                  <span className="text-[10px] font-mono text-md-on-surface-variant">
                    Dentro de View-* · Nunca se dibujan
                  </span>
                </div>
                <p className="text-[11px] text-md-on-surface-variant">
                  Dibuja cualquier forma/marca temporal con nombre <span className="font-mono text-md-on-surface">Ref-</span> para posicionar piezas heredadas de <span className="font-mono text-md-on-surface">Shared/</span> o fijar pivotes de esa vista según su centro geométrico:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-xl bg-md-surface-container/60 space-y-1">
                    <div className="font-semibold text-md-primary">Alinear rasgos Shared/</div>
                    <div className="font-mono text-[10px] text-md-on-surface leading-relaxed">
                      Ref-Mouth · Ref-Nose · Ref-Mole · Ref-Face-Hair · Ref-Eye-Near/Far · Ref-Brow-Near/Far
                    </div>
                    <div className="text-[10px] text-md-on-surface-variant">
                      Admite prefijo <span className="font-mono">Ref-Shared-*</span> o <span className="font-mono">Left/Right</span>.
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-md-surface-container/60 space-y-1">
                    <div className="font-semibold text-md-tertiary">Fijar pivotes de rotación</div>
                    <div className="font-mono text-[10px] text-md-on-surface leading-relaxed">
                      Ref-Pivot-Head · Ref-Pivot-Neck · Ref-Pivot-Body
                    </div>
                    <div className="text-[10px] text-md-on-surface-variant">
                      Sobreescribe el pivote automático de cabeza, cuello o squash corporal en esa vista.
                    </div>
                  </div>
                </div>
              </div>

              {/* Piezas y Reglas Específicas */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                <div className="p-3 rounded-2xl border border-md-outline-variant/80 bg-md-surface-lowest space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-md-on-surface">
                    <Layers className="w-3.5 h-3.5 text-md-primary shrink-0" />
                    <span>Brazos, Piernas y Extras</span>
                  </div>
                  <ul className="space-y-1 text-md-on-surface-variant">
                    <li>
                      <span className="font-mono text-md-on-surface">Arm-&#123;Left|Right&#125;-&#123;Over|Under&#125;</span>: usa{' '}
                      <span className="font-mono">Full/</span> o articulado (<span className="font-mono">Upper-Arm + Forearm + Hands</span>).
                    </li>
                    <li>
                      <span className="font-mono text-md-on-surface">Piernas</span>: bloque por vista (<span className="font-mono">Legs-Front / 3Q / Side / Back-*</span>) o separadas (<span className="font-mono">Legs/Left</span> + <span className="font-mono">Legs/Right</span>).
                    </li>
                    <li>
                      <span className="font-mono text-md-on-surface">Extras Front/Mid/Back</span>: cualquier grupo propio con sufijo <span className="font-mono">-Front/-Mid/-Back</span> (ej. capa o bufanda) se vincula como par de profundidad.
                    </li>
                  </ul>
                </div>

                <div className="p-3 rounded-2xl border border-md-outline-variant/80 bg-md-surface-lowest space-y-1.5">
                  <div className="text-xs font-semibold text-md-on-surface">
                    Ojos, Cejas, Bocas A–H y Perfil
                  </div>
                  <ul className="space-y-1 text-md-on-surface-variant">
                    <li>
                      <span className="font-mono text-md-on-surface">Ojos</span>: <span className="font-mono">Sclera, Pupil, Narrow-Pupils, Wide-Pupils, Lids</span>; parpadeo en <span className="font-mono">Softly-Closed</span> / <span className="font-mono">Closed</span>.
                    </li>
                    <li>
                      <span className="font-mono text-md-on-surface">Cejas</span>: carpeta hermana fuera de <span className="font-mono">Eye-*</span> (no anidar dentro del ojo).
                    </li>
                    <li>
                      <span className="font-mono text-md-on-surface">Bocas (A–H obligatorias)</span>: <span className="font-mono">A</span> m/b/p · <span className="font-mono">B</span> i/cons. · <span className="font-mono">C</span> e · <span className="font-mono">D</span> a · <span className="font-mono">E</span> o · <span className="font-mono">F</span> u · <span className="font-mono">G</span> f/v · <span className="font-mono">H</span> l. Igual en <span className="font-mono">View-Side/Mouth-Side</span>.
                    </li>
                  </ul>
                </div>
              </div>

              {/* Compact Tiers Overview */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {PSD_BLUEPRINT_TIERS.map((tier) => (
                  <div
                    key={tier.id}
                    className="p-3 rounded-2xl border border-md-outline-variant/80 bg-md-surface-lowest space-y-2"
                  >
                    <div className="text-xs font-semibold text-md-primary">{tier.title}</div>
                    <div className="space-y-1">
                      {tier.items.map((item) => (
                        <div
                          key={item.path}
                          title={item.purpose}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="font-mono text-md-on-surface truncate">
                            {item.tag}
                          </span>
                          <span className="text-[10px] text-md-on-surface-variant truncate">
                            {item.path.split('/').pop()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-md-on-surface-variant">
                  Estructura estándar recomendada (lienzo 2048×2048)
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-full border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface cursor-pointer whitespace-nowrap"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-md-tertiary" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-md-on-surface-variant" />
                  )}
                  <span>{copied ? 'Copiado' : 'Copiar árbol'}</span>
                </button>
              </div>
              <pre className="text-[11px] font-mono text-md-on-surface bg-md-surface-lowest border border-md-outline-variant rounded-2xl p-3.5 overflow-x-auto leading-relaxed whitespace-pre">
                {treeText}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
