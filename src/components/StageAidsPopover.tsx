import {
  ChevronDown,
  Contrast,
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  Lock,
  MessageSquare,
  RotateCcw,
  Ruler,
  Unlock,
} from 'lucide-react';

interface StageAidsPopoverProps {
  open: boolean;
  onToggleOpen: () => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  placement: 'down' | 'up';
  isBackView: boolean;
  autoBlink: boolean;
  onToggleAutoBlink: () => void;
  studioOpenMouth: boolean;
  onToggleOpenMouth: () => void;
  studioSilhouette: boolean;
  onToggleSilhouette: () => void;
  onionSkinZero: boolean;
  onToggleOnionSkinZero: () => void;
  showGizmo: boolean;
  onToggleGizmo: () => void;
  hideHair: boolean;
  onToggleHideHair: () => void;
  showRefGuides: boolean;
  onToggleRefGuides: () => void;
  guidesEditable: boolean;
  onToggleGuidesEditable: () => void;
  onResetGuideLines: () => void;
  wrapperClassName?: string;
}

export function StageAidsPopover({
  open,
  onToggleOpen,
  containerRef,
  placement,
  isBackView,
  autoBlink,
  onToggleAutoBlink,
  studioOpenMouth,
  onToggleOpenMouth,
  studioSilhouette,
  onToggleSilhouette,
  onionSkinZero,
  onToggleOnionSkinZero,
  showGizmo,
  onToggleGizmo,
  hideHair,
  onToggleHideHair,
  showRefGuides,
  onToggleRefGuides,
  guidesEditable,
  onToggleGuidesEditable,
  onResetGuideLines,
  wrapperClassName = 'relative shrink-0',
}: StageAidsPopoverProps) {
  const activeBlink = autoBlink && !isBackView;
  const activeOpenMouth = studioOpenMouth && !isBackView;
  const activeCount =
    (onionSkinZero ? 1 : 0) +
    (showGizmo ? 1 : 0) +
    (showRefGuides ? 1 : 0) +
    (hideHair ? 1 : 0) +
    (studioSilhouette ? 1 : 0) +
    (activeOpenMouth ? 1 : 0) +
    (activeBlink ? 1 : 0);

  const isUp = placement === 'up';

  return (
    <div ref={containerRef} className={wrapperClassName}>
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={open}
        aria-haspopup="menu"
        title="Ayudas visuales y pruebas rápidas (Parpadeo, Boca, Silueta, Pivote, Cebolla 0, Sin pelo, Guías)"
        className={`inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          isUp
            ? `px-3 py-1.5 text-[11px] font-medium rounded-full ${
                open
                  ? 'bg-md-secondary-container text-md-on-secondary-container'
                  : 'bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
              }`
            : `px-2.5 py-1 text-xs rounded-lg border ${
                open
                  ? 'border-md-primary/45 bg-md-secondary-container text-md-on-secondary-container'
                  : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
              }`
        }`}
      >
        <span>Ayudas</span>
        {activeCount > 0 && (
          <span className="font-mono tabular-nums text-[10px]">· {activeCount}</span>
        )}
        <ChevronDown
          className={`w-3 h-3 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute right-0 ${
            isUp ? 'bottom-full mb-2 w-56 rounded-2xl md-elevation-3' : 'mt-1.5 w-52 rounded-xl shadow-xl'
          } p-1.5 border border-md-outline-variant bg-md-surface-high z-40 space-y-1`}
        >
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={activeBlink}
            disabled={isBackView}
            onClick={onToggleAutoBlink}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-xl transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
              activeBlink
                ? 'bg-md-secondary-container text-md-on-secondary-container'
                : 'text-md-on-surface hover:bg-md-surface-highest'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Eye className="w-3.5 h-3.5" />
              Parpadeo
            </span>
            <span className="text-[10px] font-mono">{activeBlink ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={activeOpenMouth}
            disabled={isBackView}
            onClick={onToggleOpenMouth}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-xl transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
              activeOpenMouth
                ? 'bg-md-secondary-container text-md-on-secondary-container'
                : 'text-md-on-surface hover:bg-md-surface-highest'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <MessageSquare className="w-3.5 h-3.5" />
              Boca abierta
            </span>
            <span className="text-[10px] font-mono">{activeOpenMouth ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={studioSilhouette}
            onClick={onToggleSilhouette}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-xl transition-colors cursor-pointer ${
              studioSilhouette
                ? 'bg-md-primary text-md-on-primary'
                : 'text-md-on-surface hover:bg-md-surface-highest'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Contrast className="w-3.5 h-3.5" />
              Silueta
            </span>
            <span className="text-[10px] font-mono">{studioSilhouette ? 'ON' : 'OFF'}</span>
          </button>

          <div className="my-1 border-t border-md-outline-variant/70" />

          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={onionSkinZero}
            onClick={onToggleOnionSkinZero}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-xl transition-colors cursor-pointer ${
              onionSkinZero
                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                : 'text-md-on-surface hover:bg-md-surface-highest'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Layers className="w-3.5 h-3.5" />
              Cebolla 0
            </span>
            <span className="text-[10px] font-mono">{onionSkinZero ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={showGizmo}
            onClick={onToggleGizmo}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-xl transition-colors cursor-pointer ${
              showGizmo
                ? 'bg-md-secondary-container text-md-on-secondary-container'
                : 'text-md-on-surface hover:bg-md-surface-highest'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Crosshair className="w-3.5 h-3.5" />
              Pivote
            </span>
            <span className="text-[10px] font-mono">{showGizmo ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={hideHair}
            onClick={onToggleHideHair}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-xl transition-colors cursor-pointer ${
              hideHair
                ? 'bg-md-secondary-container text-md-on-secondary-container'
                : 'text-md-on-surface hover:bg-md-surface-highest'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {hideHair ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              Sin pelo
            </span>
            <span className="text-[10px] font-mono">{hideHair ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={showRefGuides}
            onClick={onToggleRefGuides}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-xl transition-colors cursor-pointer ${
              showRefGuides
                ? 'bg-md-secondary-container text-md-on-secondary-container'
                : 'text-md-on-surface hover:bg-md-surface-highest'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Ruler className="w-3.5 h-3.5" />
              Guías de altura
            </span>
            <span className="text-[10px] font-mono">{showRefGuides ? 'ON' : 'OFF'}</span>
          </button>

          {showRefGuides && (
            <div className="flex items-center gap-1 px-1 pt-0.5">
              <button
                type="button"
                onClick={onToggleGuidesEditable}
                className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] rounded-lg border transition-colors cursor-pointer ${
                  guidesEditable
                    ? 'border-amber-500/60 bg-amber-500/18 text-amber-900 dark:text-amber-200 font-medium'
                    : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface'
                }`}
              >
                {guidesEditable ? (
                  <>
                    <Unlock className="w-3 h-3" />
                    <span>Mover ON</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3 h-3" />
                    <span>Mover guías</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onResetGuideLines}
                title="Restablecer líneas guía"
                aria-label="Restablecer líneas guía"
                className="p-1 rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
