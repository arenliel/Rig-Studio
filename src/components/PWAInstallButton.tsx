import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWA';

interface Props {
  variant?: 'header' | 'drawer';
  onActionComplete?: () => void;
}

export const PWAInstallButton: React.FC<Props> = ({
  variant = 'header',
  onActionComplete,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    const accepted = await install();
    if (accepted) {
      onActionComplete?.();
    }
  };

  if (isInstallable) {
    return variant === 'drawer' ? (
      <button
        type="button"
        onClick={handleInstallClick}
        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 text-xs font-medium rounded-xl border border-md-primary/40 bg-md-secondary-container text-md-on-secondary-container cursor-pointer transition-colors"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Instalar app (uso sin conexión)</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={handleInstallClick}
        title="Instalar aplicación para trabajar sin conexión"
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-md-primary/40 bg-md-secondary-container hover:brightness-105 text-md-on-secondary-container transition-all cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] lg:min-h-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden xl:inline">Instalar</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Instalar en pantalla de inicio (iOS)"
          className={
            variant === 'drawer'
              ? 'w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 text-xs font-medium rounded-xl border border-md-outline-variant bg-md-surface-container text-md-on-surface cursor-pointer'
              : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-md-outline-variant bg-md-surface-container hover:bg-md-surface-high text-md-on-surface transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] lg:min-h-0'
          }
        >
          <Smartphone className="w-3.5 h-3.5 text-md-primary shrink-0" />
          <span>{variant === 'drawer' ? 'Instalar en iPhone / iPad' : 'Instalar'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-md-scrim backdrop-blur-xs"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-title"
              className="w-full max-w-sm rounded-2xl border border-md-outline-variant bg-md-surface-high p-5 shadow-2xl space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 id="ios-install-title" className="text-sm font-semibold text-md-on-surface">
                  Instalar en iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Cerrar"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-md-on-surface-variant hover:bg-md-surface-highest cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-md-on-surface-variant space-y-2 leading-relaxed">
                <li className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-md-primary">1.</span>
                  <span>
                    Pulsa el botón <strong className="text-md-on-surface inline-flex items-center gap-1">Compartir <Share className="w-3.5 h-3.5 inline" /></strong> en la barra de Safari.
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-md-primary">2.</span>
                  <span>
                    Desliza hacia abajo y elige <strong className="text-md-on-surface">Añadir a pantalla de inicio</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => {
                  setShowIOSGuide(false);
                  onActionComplete?.();
                }}
                className="w-full min-h-[44px] rounded-xl bg-md-primary text-md-on-primary text-xs font-medium cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
