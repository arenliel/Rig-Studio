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
      style={{ left: `calc(7px + (100% - 14px) * ${pct})` }}
      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full transition-all duration-150 ${
        active
          ? 'w-[3px] h-4 bg-amber-500 dark:bg-amber-400 shadow-[0_0_0_1px_rgba(0,0,0,0.28)] z-10'
          : 'w-[2px] h-2.5 bg-amber-500/75 dark:bg-amber-400/70'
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
    <div className="lg:hidden flex items-center justify-between gap-2 px-2 py-1 rounded-md border border-md-outline bg-md-surface-high/95 text-[10px] text-md-on-surface shadow-sm">
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {comparable ? (
          <>
            <span className="font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
              {refShortLabel}: <span className="font-mono tabular-nums">{refFormatted}</span>
            </span>
            <span aria-hidden="true" className="text-md-outline">·</span>
            <span
              className={`font-mono tabular-nums whitespace-nowrap ${
                isMatched
                  ? 'text-emerald-700 dark:text-emerald-300 font-medium'
                  : 'text-md-on-surface-variant'
              }`}
            >
              {deltaFormatted}
            </span>
            {note && (
              <span className="text-[9px] text-md-on-surface-variant truncate">({note})</span>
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
          className="px-1.5 py-0.5 rounded bg-md-primary text-md-on-primary text-[10px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          Igualar
        </button>
      )}
    </div>
  );
}

