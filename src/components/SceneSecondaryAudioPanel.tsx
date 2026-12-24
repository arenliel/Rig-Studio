import { Music, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import React, { useRef } from 'react';
import {
  resolveSecondaryAudioConfig,
  type SecondaryAudioConfig,
} from '../rig/sceneAudioMix';

interface SceneSecondaryAudioPanelProps {
  config?: SecondaryAudioConfig;
  durationSec: number;
  hasBlob: boolean;
  onUploadFile: (file: File) => void;
  onUpdateConfig: (patch: Partial<SecondaryAudioConfig>) => void;
  onRemove: () => void;
}

export const SceneSecondaryAudioPanel: React.FC<SceneSecondaryAudioPanelProps> = ({
  config,
  durationSec,
  hasBlob,
  onUploadFile,
  onUpdateConfig,
  onRemove,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cfg = resolveSecondaryAudioConfig(config);
  const totalDur = Math.max(0.5, durationSec);

  // Micro SVG envelope path for offset + fadeIn + plateau + fadeOut
  const xStart = Math.min(95, (cfg.offsetSec / totalDur) * 100);
  const xFadeIn = Math.min(100, ((cfg.offsetSec + cfg.fadeInSec) / totalDur) * 100);
  const xFadeOut = Math.max(xFadeIn, ((totalDur - cfg.fadeOutSec) / totalDur) * 100);
  const yPeak = cfg.muted ? 26 : Math.max(3, Math.round(26 - cfg.volume * 22));
  const envPath = `M 0 26 L ${xStart.toFixed(1)} 26 L ${xFadeIn.toFixed(1)} ${yPeak} L ${xFadeOut.toFixed(1)} ${yPeak} L 100 26`;

  return (
    <div className="space-y-2 pt-3 border-t border-md-outline-variant">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-md-on-surface flex items-center gap-1.5">
          <Music className="w-3.5 h-3.5 text-md-primary" />
          <span>Pista adicional (BGM / SFX)</span>
        </span>
        <div className="flex items-center gap-1">
          <input
            ref={inputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="px-2 py-1 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-container text-md-on-surface flex items-center gap-1 cursor-pointer"
          >
            <Upload className="w-3 h-3" />
            <span>{hasBlob ? 'Cambiar' : 'Cargar'}</span>
          </button>
          {hasBlob && (
            <>
              <button
                type="button"
                onClick={() => onUpdateConfig({ muted: !cfg.muted })}
                className={`p-1 rounded border cursor-pointer ${
                  cfg.muted
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-container'
                }`}
                title={cfg.muted ? 'Activar pista' : 'Silenciar pista'}
              >
                {cfg.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={onRemove}
                className="p-1 rounded border border-md-outline-variant bg-md-surface-lowest text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                title="Quitar pista BGM/SFX"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {!hasBlob ? (
        <p className="text-[10px] text-md-on-surface-variant">
          {cfg.name
            ? `Pista previa "${cfg.name}" pendiente de recargar.`
            : 'Añade música de fondo o un efecto ambiente que se mezcle automáticamente al reproducir y exportar.'}
        </p>
      ) : (
        <div className="space-y-2 p-2.5 rounded-lg border border-md-outline-variant bg-md-surface-lowest">
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="truncate font-medium text-md-on-surface">{cfg.name || 'Audio BGM/SFX'}</span>
            <label className="flex items-center gap-1 text-md-on-surface-variant cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={cfg.loop}
                onChange={(e) => onUpdateConfig({ loop: e.target.checked })}
                className="accent-md-primary"
              />
              <span>Bucle</span>
            </label>
          </div>

          <svg viewBox="0 0 100 28" className="w-full h-7 rounded bg-md-surface-container/50 border border-md-outline-variant/50">
            <path d={`${envPath} L 0 26 Z`} className="fill-md-primary/15" />
            <path d={envPath} fill="none" strokeWidth="1.5" className="stroke-md-primary" />
          </svg>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-md-on-surface-variant">
                <span>Volumen</span>
                <span className="font-mono">{Math.round(cfg.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={cfg.volume}
                onChange={(e) => onUpdateConfig({ volume: Number(e.target.value) })}
                className="studio-slider"
              />
            </label>

            <label className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-md-on-surface-variant">
                <span>Inicio (offset)</span>
                <span className="font-mono">{cfg.offsetSec.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(1, Math.floor(totalDur))}
                step={0.1}
                value={Math.min(cfg.offsetSec, Math.max(1, Math.floor(totalDur)))}
                onChange={(e) => onUpdateConfig({ offsetSec: Number(e.target.value) })}
                className="studio-slider"
              />
            </label>

            <label className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-md-on-surface-variant">
                <span>Fade entrada</span>
                <span className="font-mono">{cfg.fadeInSec.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={5}
                step={0.1}
                value={cfg.fadeInSec}
                onChange={(e) => onUpdateConfig({ fadeInSec: Number(e.target.value) })}
                className="studio-slider"
              />
            </label>

            <label className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-md-on-surface-variant">
                <span>Fade salida</span>
                <span className="font-mono">{cfg.fadeOutSec.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={5}
                step={0.1}
                value={cfg.fadeOutSec}
                onChange={(e) => onUpdateConfig({ fadeOutSec: Number(e.target.value) })}
                className="studio-slider"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
