import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ActiveSliderComparison } from '../rig/referenceComparison';
import type { HeadAngle } from '../types/rig';

interface ReferenceCompareContextValue {
  compareEnabled: boolean;
  referenceAng: HeadAngle;
  activeComparison: ActiveSliderComparison | null;
  reportComparison: (next: ActiveSliderComparison, keepOpen?: boolean) => void;
  scheduleClearComparison: (sliderId?: string) => void;
  clearComparisonNow: () => void;
}

const DEFAULT_CTX: ReferenceCompareContextValue = {
  compareEnabled: false,
  referenceAng: 'fr',
  activeComparison: null,
  reportComparison: () => {},
  scheduleClearComparison: () => {},
  clearComparisonNow: () => {},
};

const ReferenceCompareContext = createContext<ReferenceCompareContextValue>(DEFAULT_CTX);

const CLEAR_DELAY_MS = 2200;

export function ReferenceCompareProvider({
  compareEnabled,
  referenceAng,
  children,
}: {
  compareEnabled: boolean;
  referenceAng: HeadAngle;
  children: React.ReactNode;
}) {
  const [activeComparison, setActiveComparison] = useState<ActiveSliderComparison | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearComparisonNow = useCallback(() => {
    clearTimer();
    setActiveComparison(null);
  }, [clearTimer]);

  const reportComparison = useCallback(
    (next: ActiveSliderComparison, keepOpen = true) => {
      if (!compareEnabled) return;
      clearTimer();
      const wrapped: ActiveSliderComparison = next.onMatch
        ? {
            ...next,
            onMatch: () => {
              next.onMatch?.();
              if (next.comparable && next.refDisplayVal !== null) {
                clearTimer();
                setActiveComparison((prev) =>
                  prev && prev.id === next.id
                    ? { ...prev, currentDisplayVal: next.refDisplayVal! }
                    : prev
                );
                timerRef.current = window.setTimeout(() => {
                  setActiveComparison((prev) => (prev && prev.id === next.id ? null : prev));
                  timerRef.current = null;
                }, CLEAR_DELAY_MS);
              }
            },
          }
        : next;
      setActiveComparison(wrapped);
      if (!keepOpen) {
        timerRef.current = window.setTimeout(() => {
          setActiveComparison(null);
          timerRef.current = null;
        }, CLEAR_DELAY_MS);
      }
    },
    [compareEnabled, clearTimer]
  );

  const scheduleClearComparison = useCallback(
    (sliderId?: string) => {
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        setActiveComparison((prev) => {
          if (!prev) return null;
          if (sliderId && prev.id !== sliderId) return prev;
          return null;
        });
        timerRef.current = null;
      }, CLEAR_DELAY_MS);
    },
    [clearTimer]
  );

  useEffect(() => {
    if (!compareEnabled) {
      clearComparisonNow();
    }
  }, [compareEnabled, clearComparisonNow]);

  useEffect(() => {
    clearComparisonNow();
  }, [referenceAng, clearComparisonNow]);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  const value = useMemo<ReferenceCompareContextValue>(
    () => ({
      compareEnabled,
      referenceAng,
      activeComparison,
      reportComparison,
      scheduleClearComparison,
      clearComparisonNow,
    }),
    [
      compareEnabled,
      referenceAng,
      activeComparison,
      reportComparison,
      scheduleClearComparison,
      clearComparisonNow,
    ]
  );

  return (
    <ReferenceCompareContext.Provider value={value}>
      {children}
    </ReferenceCompareContext.Provider>
  );
}

export function useReferenceCompare(): ReferenceCompareContextValue {
  return useContext(ReferenceCompareContext);
}

export function RefGhostTick({
  fraction,
  active,
  title,
}: {
  fraction: number | null;
  active: boolean;
  title?: string;
}) {
  if (fraction === null) return null;
  const pct = Math.max(0, Math.min(1, fraction));
  return (
    <span
      aria-hidden="true"
      title={title}
      style={{ left: `calc(8px + (100% - 16px) * ${pct})` }}
      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full transition-all duration-150 ${
        active
          ? 'w-[3px] h-4 bg-md-tertiary shadow-[0_0_0_1px_rgba(0,0,0,0.28)] z-10'
          : 'w-[2px] h-2.5 bg-md-tertiary/80'
      }`}
    />
  );
}

export function RefMobileChip({
  refShortLabel,
  comparable,
  refFormatted,
  deltaFormatted,
  note,
  onMatch,
  isMatched,
}: {
  refShortLabel: string;
  comparable: boolean;
  refFormatted: string;
  deltaFormatted: string;
  note?: string;
  onMatch?: () => void;
  isMatched?: boolean;
}) {
  return (
    <div className="lg:hidden flex items-center justify-between gap-2 px-3 py-1.5 rounded-2xl bg-md-surface-high/95 md-elevation-1 text-[11px] text-md-on-surface">
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {comparable ? (
          <>
            <span className="font-medium text-md-on-warning-container whitespace-nowrap">
              {refShortLabel}: <span className="font-mono tabular-nums">{refFormatted}</span>
            </span>
            <span aria-hidden="true" className="text-md-outline">·</span>
            <span
              className={`font-mono tabular-nums whitespace-nowrap ${
                isMatched
                  ? 'text-md-tertiary font-medium'
                  : 'text-md-on-surface-variant'
              }`}
            >
              {deltaFormatted}
            </span>
            {note && (
              <span className="text-[11px] text-md-on-surface-variant truncate">({note})</span>
            )}
          </>
        ) : (
          <span className="text-md-on-surface-variant">{note || `No aplica en ${refShortLabel}`}</span>
        )}
      </div>
      {comparable && onMatch && !isMatched && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onMatch();
          }}
          className="px-2.5 py-0.5 rounded-full bg-md-primary text-md-on-primary text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          Igualar
        </button>
      )}
    </div>
  );
}

