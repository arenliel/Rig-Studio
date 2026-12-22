import { Check, Copy, Download, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { getAvailableAnglesFromCapabilities } from '../rig/armResolver';
import { HEAD_ANGLE_LABELS } from '../rig/defaultProfiles';
import { buildPhotoshopPoseExport, downloadJsonFile, type ExportTargetPreset } from '../rig/photoshopExport';
import type { ExpressionState, RigAssetBundle, RigPoseProfile } from '../types/rig';

interface PoseExportViewProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  expr: ExpressionState;
  onImportProfileJson: (profile: RigPoseProfile) => void;
}

type PresetChoiceId =
  | 'q3-yaw-plus1'
  | 'q3-yaw-zero'
  | 'q3-yaw-minus1'
  | 'q3-pitch-plus1'
  | 'q3-pitch-minus1'
  | 'fr-yaw-plus1'
  | 'fr-yaw-zero'
  | 'fr-yaw-minus1'
  | 'fr-pitch-plus1'
  | 'fr-pitch-minus1'
  | 'profile-yaw-plus1'
  | 'profile-yaw-minus1'
  | 'back34-yaw-plus1'
  | 'back34-yaw-minus1'
  | 'back0-yaw-plus1'
  | 'back0-yaw-minus1'
  | 'body-plus1'
  | 'body-zero'
  | 'body-minus1'
  | 'body-pitch-plus1'
  | 'body-pitch-minus1'
  | 'live';

export function PoseExportView({
  bundle,
  profile,
  expr,
  onImportProfileJson,
}: PoseExportViewProps) {
  const [selectedId, setSelectedId] = useState<PresetChoiceId>('q3-yaw-plus1');
  const [copied, setCopied] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const availableAngles = useMemo(
    () => getAvailableAnglesFromCapabilities(bundle.capabilities),
    [bundle.capabilities]
  );

  const poseOptions = useMemo(() => {
    const opts: Array<{ id: PresetChoiceId; label: string; group: string }> = [];
    if (availableAngles.includes('q3')) {
      opts.push(
        { id: 'q3-yaw-plus1', label: 'Vista 3/4 · Yaw +1 (hacia centro/izq)', group: 'Vista 3/4' },
        { id: 'q3-yaw-zero', label: 'Vista 3/4 · Pose 0 (neutra)', group: 'Vista 3/4' },
        { id: 'q3-yaw-minus1', label: 'Vista 3/4 · Yaw −1 (hacia perfil/der)', group: 'Vista 3/4' },
        { id: 'q3-pitch-plus1', label: 'Vista 3/4 · Pitch +1 (abajo)', group: 'Vista 3/4' },
        { id: 'q3-pitch-minus1', label: 'Vista 3/4 · Pitch −1 (arriba)', group: 'Vista 3/4' }
      );
    }
    if (availableAngles.includes('fr')) {
      opts.push(
        { id: 'fr-yaw-plus1', label: 'Vista Frontal 0 · Yaw +1', group: 'Vista Frontal (0)' },
        { id: 'fr-yaw-zero', label: 'Vista Frontal 0 · Pose 0 (neutra)', group: 'Vista Frontal (0)' },
        { id: 'fr-yaw-minus1', label: 'Vista Frontal 0 · Yaw −1', group: 'Vista Frontal (0)' },
        { id: 'fr-pitch-plus1', label: 'Vista Frontal 0 · Pitch +1 (abajo)', group: 'Vista Frontal (0)' },
        { id: 'fr-pitch-minus1', label: 'Vista Frontal 0 · Pitch −1 (arriba)', group: 'Vista Frontal (0)' }
      );
    }
    if (availableAngles.includes('profile')) {
      opts.push(
        { id: 'profile-yaw-plus1', label: 'Vista Perfil 90° · Yaw +1', group: 'Vista Perfil 90°' },
        { id: 'profile-yaw-minus1', label: 'Vista Perfil 90° · Yaw −1', group: 'Vista Perfil 90°' }
      );
    }
    if (availableAngles.includes('back34')) {
      opts.push(
        { id: 'back34-yaw-plus1', label: 'Vista Espalda 3/4 · Yaw +1', group: 'Vista Espalda 3/4' },
        { id: 'back34-yaw-minus1', label: 'Vista Espalda 3/4 · Yaw −1', group: 'Vista Espalda 3/4' }
      );
    }
    if (availableAngles.includes('back0')) {
      opts.push(
        { id: 'back0-yaw-plus1', label: 'Vista Espalda 0 · Yaw +1', group: 'Vista Espalda 0' },
        { id: 'back0-yaw-minus1', label: 'Vista Espalda 0 · Yaw −1', group: 'Vista Espalda 0' }
      );
    }
    const activeViewLabel = HEAD_ANGLE_LABELS[expr.ang] || 'Vista Activa';
    opts.push(
      { id: 'body-plus1', label: `Cuerpo (${activeViewLabel}) · Giro Corporal +1`, group: 'Cuerpo' },
      { id: 'body-zero', label: `Cuerpo (${activeViewLabel}) · Pose 0 (neutra)`, group: 'Cuerpo' },
      { id: 'body-minus1', label: `Cuerpo (${activeViewLabel}) · Giro Corporal −1`, group: 'Cuerpo' },
      { id: 'body-pitch-plus1', label: `Cuerpo (${activeViewLabel}) · Pitch Corporal +1 (abajo)`, group: 'Cuerpo' },
      { id: 'body-pitch-minus1', label: `Cuerpo (${activeViewLabel}) · Pitch Corporal −1 (arriba)`, group: 'Cuerpo' },
      { id: 'live', label: 'Instantánea Interpolada Actual (Canvas)', group: 'Tiempo Real' }
    );
    return opts;
  }, [availableAngles, expr.ang]);

  const effectiveSelectedId: PresetChoiceId = useMemo(
    () => (poseOptions.some((o) => o.id === selectedId) ? selectedId : poseOptions[0]?.id || 'live'),
    [poseOptions, selectedId]
  );

  const exportTarget: ExportTargetPreset = useMemo(() => {
    switch (effectiveSelectedId) {
      case 'q3-yaw-plus1':
        return { kind: 'head', ang: 'q3', axis: 'yaw', extreme: 'plus1' };
      case 'q3-yaw-zero':
        return { kind: 'head', ang: 'q3', axis: 'yaw', extreme: 'zero' };
      case 'q3-yaw-minus1':
        return { kind: 'head', ang: 'q3', axis: 'yaw', extreme: 'minus1' };
      case 'q3-pitch-plus1':
        return { kind: 'head', ang: 'q3', axis: 'pitch', extreme: 'plus1' };
      case 'q3-pitch-minus1':
        return { kind: 'head', ang: 'q3', axis: 'pitch', extreme: 'minus1' };
      case 'fr-yaw-plus1':
        return { kind: 'head', ang: 'fr', axis: 'yaw', extreme: 'plus1' };
      case 'fr-yaw-zero':
        return { kind: 'head', ang: 'fr', axis: 'yaw', extreme: 'zero' };
      case 'fr-yaw-minus1':
        return { kind: 'head', ang: 'fr', axis: 'yaw', extreme: 'minus1' };
      case 'fr-pitch-plus1':
        return { kind: 'head', ang: 'fr', axis: 'pitch', extreme: 'plus1' };
      case 'fr-pitch-minus1':
        return { kind: 'head', ang: 'fr', axis: 'pitch', extreme: 'minus1' };
      case 'profile-yaw-plus1':
        return { kind: 'head', ang: 'profile', axis: 'yaw', extreme: 'plus1' };
      case 'profile-yaw-minus1':
        return { kind: 'head', ang: 'profile', axis: 'yaw', extreme: 'minus1' };
      case 'back34-yaw-plus1':
        return { kind: 'head', ang: 'back34', axis: 'yaw', extreme: 'plus1' };
      case 'back34-yaw-minus1':
        return { kind: 'head', ang: 'back34', axis: 'yaw', extreme: 'minus1' };
      case 'back0-yaw-plus1':
        return { kind: 'head', ang: 'back0', axis: 'yaw', extreme: 'plus1' };
      case 'back0-yaw-minus1':
        return { kind: 'head', ang: 'back0', axis: 'yaw', extreme: 'minus1' };
      case 'body-plus1':
        return { kind: 'body', ang: expr.ang, axis: 'body', extreme: 'plus1' };
      case 'body-zero':
        return { kind: 'body', ang: expr.ang, axis: 'body', extreme: 'zero' };
      case 'body-minus1':
        return { kind: 'body', ang: expr.ang, axis: 'body', extreme: 'minus1' };
      case 'body-pitch-plus1':
        return { kind: 'body', ang: expr.ang, axis: 'bodyPitch', extreme: 'plus1' };
      case 'body-pitch-minus1':
        return { kind: 'body', ang: expr.ang, axis: 'bodyPitch', extreme: 'minus1' };
      case 'live':
      default:
        return {
          kind: 'live',
          ang: expr.ang,
          yaw: expr.yaw,
          pitch: expr.pitch,
          bodyTurn: expr.bodyTurn,
          bodyPitch: expr.bodyPitch ?? 0,
        };
    }
  }, [effectiveSelectedId, expr]);

  const poseExport = useMemo(
    () => buildPhotoshopPoseExport(bundle, profile, exportTarget),
    [bundle, profile, exportTarget]
  );

  const jsonString = useMemo(() => JSON.stringify(poseExport, null, 2), [poseExport]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(jsonString);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadPose = () => {
    downloadJsonFile(`${poseExport.poseId}.json`, poseExport);
  };

  const handleDownloadAllBundle = () => {
    const specs: Record<string, ReturnType<typeof buildPhotoshopPoseExport>> = {};
    for (const viewAng of availableAngles) {
      const prefix =
        viewAng === 'q3'
          ? 'head3q'
          : viewAng === 'fr'
            ? 'headFront'
            : viewAng === 'profile'
              ? 'headProfile'
              : viewAng === 'back34'
                ? 'headBack34'
                : 'headBack0';
      specs[`${prefix}YawPlus1`] = buildPhotoshopPoseExport(bundle, profile, {
        kind: 'head',
        ang: viewAng,
        axis: 'yaw',
        extreme: 'plus1',
      });
      specs[`${prefix}YawMinus1`] = buildPhotoshopPoseExport(bundle, profile, {
        kind: 'head',
        ang: viewAng,
        axis: 'yaw',
        extreme: 'minus1',
      });
      if (viewAng === 'q3' || viewAng === 'fr') {
        specs[`${prefix}PitchPlus1`] = buildPhotoshopPoseExport(bundle, profile, {
          kind: 'head',
          ang: viewAng,
          axis: 'pitch',
          extreme: 'plus1',
        });
        specs[`${prefix}PitchMinus1`] = buildPhotoshopPoseExport(bundle, profile, {
          kind: 'head',
          ang: viewAng,
          axis: 'pitch',
          extreme: 'minus1',
        });
      }
    }
    specs.bodyPlus1 = buildPhotoshopPoseExport(bundle, profile, {
      kind: 'body',
      ang: expr.ang,
      axis: 'body',
      extreme: 'plus1',
    });
    specs.bodyMinus1 = buildPhotoshopPoseExport(bundle, profile, {
      kind: 'body',
      ang: expr.ang,
      axis: 'body',
      extreme: 'minus1',
    });
    specs.bodyPitchPlus1 = buildPhotoshopPoseExport(bundle, profile, {
      kind: 'body',
      ang: expr.ang,
      axis: 'bodyPitch',
      extreme: 'plus1',
    });
    specs.bodyPitchMinus1 = buildPhotoshopPoseExport(bundle, profile, {
      kind: 'body',
      ang: expr.ang,
      axis: 'bodyPitch',
      extreme: 'minus1',
    });

    const allPoses = {
      schemaVersion: '1.0.0',
      exporter: bundle.rigDefinition.name || 'Rig Studio',
      exportedAt: new Date().toISOString(),
      sourceAsset: bundle.sourceName,
      rigPoseProfile: profile,
      photoshopPoseSpecs: specs,
    };
    downloadJsonFile('rig-complete-poses.json', allPoses);
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const candidate = parsed.rigPoseProfile || parsed;
      if (!candidate.head3qYaw || !candidate.headFrontYaw || !candidate.bodyPose) {
        throw new Error('El JSON no contiene un perfil completo de poses (rigPoseProfile).');
      }
      onImportProfileJson(candidate as RigPoseProfile);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'JSON inválido.');
    }
  };

  return (
    <div className="max-w-[1320px] mx-auto px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-md-outline-variant pb-4">
        <div>
          <h1 className="text-xl font-semibold text-md-on-surface">
            Especificación JSON Compatible con Photoshop
          </h1>
          <p className="text-xs text-md-on-surface-variant mt-1">
            Genera valores exactos de Transformación Libre (ΔX, ΔY, W%, H%, Ángulo y Punto de Referencia 3×3) para humanos, editores de imagen o IAs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => handleImportJson(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-md-outline-variant text-md-on-surface hover:bg-md-surface-high transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Importar Perfil .json
          </button>
          <button
            type="button"
            onClick={handleDownloadAllBundle}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-md-outline-variant text-md-on-surface hover:bg-md-surface-high transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar Todas las Poses
          </button>
          <button
            type="button"
            onClick={handleDownloadPose}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary transition-all cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar {poseExport.poseId}.json
          </button>
        </div>
      </div>

      {importError && (
        <div className="p-3 rounded-lg bg-red-500/12 border border-red-600/35 dark:border-red-500/30 text-xs text-red-800 dark:text-red-200">
          {importError}
        </div>
      )}

      {/* Pose Selector + Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-3 bg-md-surface-container border border-md-outline-variant rounded-xl p-3 space-y-1.5">
          <div className="text-xs font-medium text-md-on-surface px-1 pb-1">
            Selecciona una Pose Clave
          </div>
          {poseOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSelectedId(opt.id)}
              className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                selectedId === opt.id
                  ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                  : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="lg:col-span-9 space-y-5">
          {/* Photoshop Free Transform Table */}
          <div className="bg-md-surface-container border border-md-outline-variant rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-md-outline-variant flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-md-on-surface">
                  {poseExport.poseTitle}
                </h2>
                <p className="text-[11px] text-md-on-surface-variant mt-0.5">
                  Lienzo PSD: {poseExport.psdCanvas.width}×{poseExport.psdCanvas.height}px · {poseExport.layers.length} capas ordenadas por profundidad (Z)
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'JSON Copiado' : 'Copiar JSON'}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-md-outline-variant text-[11px] text-md-on-surface-variant bg-md-surface-lowest">
                    <th className="py-2 px-3 font-medium">Z · Capa</th>
                    <th className="py-2 px-3 font-medium">Pivote 3×3 (PS)</th>
                    <th className="py-2 px-3 font-medium text-right">Ancla PSD (X, Y)</th>
                    <th className="py-2 px-3 font-medium text-right">ΔX / ΔY</th>
                    <th className="py-2 px-3 font-medium text-right">W% / H%</th>
                    <th className="py-2 px-3 font-medium text-right">Ángulo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-md-outline-variant/60 text-xs">
                  {poseExport.layers.map((layer) => {
                    const ft = layer.photoshopFreeTransform;
                    return (
                      <tr key={layer.slotId} className="hover:bg-md-surface-high/60">
                        <td className="py-2 px-3">
                          <div className="font-medium text-md-on-surface">
                            <span className="font-mono text-md-on-surface-variant mr-1.5">{layer.zOrder}.</span>
                            {layer.label}
                          </div>
                          <div className="text-[11px] text-md-on-surface-variant truncate max-w-xs">
                            {layer.riggingNote}
                          </div>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <div className="text-md-on-surface">{ft.referencePointLabel}</div>
                          <div className="text-[11px] font-mono text-md-on-surface-variant">
                            {ft.referencePoint9Grid}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-md-on-surface-variant whitespace-nowrap">
                          {ft.referencePointCanvasPx.x}, {ft.referencePointCanvasPx.y}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-md-on-surface whitespace-nowrap">
                          {ft.deltaX_px >= 0 ? `+${ft.deltaX_px}` : ft.deltaX_px} /{' '}
                          {ft.deltaY_px >= 0 ? `+${ft.deltaY_px}` : ft.deltaY_px} px
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-md-primary whitespace-nowrap">
                          {ft.scaleX_pct}% / {ft.scaleY_pct}%
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-md-on-surface whitespace-nowrap">
                          {ft.rotation_deg >= 0 ? `+${ft.rotation_deg}` : ft.rotation_deg}°
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Raw JSON Preview */}
          <div className="bg-md-surface-container border border-md-outline-variant rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-md-outline-variant text-xs font-medium text-md-on-surface">
              Vista previa del archivo {poseExport.poseId}.json
            </div>
            <pre className="p-4 text-[11px] font-mono text-md-on-surface-variant bg-md-surface-lowest overflow-x-auto max-h-[360px] studio-scroll leading-relaxed">
              {jsonString}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
