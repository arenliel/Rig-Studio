import { HelpCircle } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface InfoTipProps {
  /** Concise explanation shown inside the tooltip popover. */
  text: string;
  /** Optional short bold header inside the popover. */
  title?: string;
  /** Accessible label for screen readers. */
  label?: string;
  /** Extra classes for the trigger icon button. */
  className?: string;
}

/**
 * Accessible, mobile-friendly contextual tooltip icon button.
 * Opens on hover/focus on desktop and toggles cleanly on tap/click on mobile,
 * rendering via a body portal so scroll containers never clip the explanation.
 */
export function InfoTip({ text, title, label, className = '' }: InfoTipProps) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hovered || pinned;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const tooltipId = useId();

  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    placement: 'top' | 'bottom';
  }>({ top: 0, left: 0, placement: 'bottom' });

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(280, Math.max(200, vw - 24));
    const estimatedPopH = popoverRef.current?.offsetHeight || 96;
    const gap = 8;

    const spaceBelow = vh - rect.bottom;
    const placement: 'top' | 'bottom' =
      spaceBelow < estimatedPopH + gap + 12 && rect.top > estimatedPopH + gap + 12
        ? 'top'
        : 'bottom';

    const top =
      placement === 'bottom'
        ? Math.min(vh - estimatedPopH - 8, rect.bottom + gap)
        : Math.max(8, rect.top - estimatedPopH - gap);

    const idealLeft = rect.left + rect.width / 2 - popW / 2;
    const left = Math.max(12, Math.min(vw - popW - 12, idealLeft));

    setCoords({ top, left, placement });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition, text, title]);

  useEffect(() => {
    if (!open) return;
    const handleViewportChange = () => updatePosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHovered(false);
        setPinned(false);
      }
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        setPinned(false);
        setHovered(false);
      }
    };

    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);

    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const scheduleHoverClose = () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setHovered(false);
    }, 110);
  };

  const cancelHoverClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const portalTarget = typeof document !== 'undefined' ? document.body : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label || (title ? `Ayuda sobre ${title}` : 'Más información')}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setPinned((prev) => !prev);
          setHovered(false);
        }}
        onMouseEnter={() => {
          cancelHoverClose();
          setHovered(true);
        }}
        onMouseLeave={scheduleHoverClose}
        onFocus={() => {
          cancelHoverClose();
          setHovered(true);
        }}
        onBlur={() => {
          setHovered(false);
        }}
        className={`inline-flex items-center justify-center align-middle rounded-full text-md-on-surface-variant/75 hover:text-md-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-md-primary/60 cursor-pointer p-0.5 transition-colors ${className}`}
      >
        <HelpCircle className="w-3.5 h-3.5 shrink-0" />
      </button>

      {open &&
        portalTarget &&
        createPortal(
          <div
            ref={popoverRef}
            id={tooltipId}
            role="tooltip"
            onMouseEnter={cancelHoverClose}
            onMouseLeave={scheduleHoverClose}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: 'min(280px, calc(100vw - 24px))',
            }}
            className="z-[90] rounded-2xl border border-md-outline-variant/60 bg-md-surface-high text-md-on-surface md-elevation-4 px-3.5 py-2.5 text-xs leading-relaxed"
          >
            {title && (
              <div className="font-medium text-md-on-surface mb-1 text-xs">
                {title}
              </div>
            )}
            <p className="text-[11px] text-md-on-surface-variant leading-snug">{text}</p>
          </div>,
          portalTarget
        )}
    </>
  );
}
