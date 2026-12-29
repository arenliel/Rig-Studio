import type { ReactNode } from 'react';
import { Check } from 'lucide-react';

interface M3SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  title?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  leadingAdornment?: ReactNode;
  trailingAdornment?: ReactNode;
}

/**
 * Genuine Material Design 3 Switch with animated handle scaling and state checkmark.
 */
export function M3Switch({
  checked,
  onChange,
  label,
  title,
  disabled = false,
  id,
  className = '',
  leadingAdornment,
  trailingAdornment,
}: M3SwitchProps) {
  return (
    <div className={`flex items-center justify-between gap-2.5 ${className}`} title={title}>
      {(label || leadingAdornment || trailingAdornment) && (
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {leadingAdornment}
          {label && (
            <label
              htmlFor={id}
              className="text-xs text-md-on-surface leading-snug cursor-pointer select-none truncate"
            >
              {label}
            </label>
          )}
          {trailingAdornment}
        </div>
      )}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex items-center shrink-0 w-[42px] h-[24px] rounded-full transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-md-primary disabled:opacity-45 disabled:cursor-not-allowed ${
          checked
            ? 'bg-md-primary'
            : 'bg-md-surface-highest border border-md-outline/60'
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-flex items-center justify-center rounded-full transition-all duration-150 md-elevation-1 ${
            checked
              ? 'w-[18px] h-[18px] translate-x-[21px] bg-md-on-primary text-md-primary'
              : 'w-[14px] h-[14px] translate-x-[4px] bg-md-outline'
          }`}
        >
          {checked && <Check className="w-3 h-3 stroke-[3]" />}
        </span>
      </button>
    </div>
  );
}

interface M3SliderTrackProps {
  value: number;
  min: number;
  max: number;
  step: number;
  /** Neutral origin where active fill starts (defaults to 0 if inside [min, max], otherwise min). */
  neutralValue?: number;
  /** Value restored on double-click of the slider track. */
  defaultValue?: number;
  onChange: (nextVal: number) => void;
  onReset?: () => void;
  onPointerDown?: () => void;
  onFocus?: () => void;
  onPointerUp?: () => void;
  onPointerCancel?: () => void;
  onBlur?: () => void;
  ariaLabel?: string;
  'data-active-axis'?: string;
  children?: ReactNode;
}

/**
 * Material Design 3 Slider Track with centered/neutral origin active fill,
 * neutral stop indicator dot, double-click reset, and ghost-tick overlay slot.
 */
export function M3SliderTrack({
  value,
  min,
  max,
  step,
  neutralValue,
  defaultValue,
  onChange,
  onReset,
  onPointerDown,
  onFocus,
  onPointerUp,
  onPointerCancel,
  onBlur,
  ariaLabel,
  'data-active-axis': dataActiveAxis,
  children,
}: M3SliderTrackProps) {
  const span = Math.max(1e-6, max - min);
  const clamped = Math.max(min, Math.min(max, value));
  const resolvedNeutral =
    neutralValue !== undefined
      ? Math.max(min, Math.min(max, neutralValue))
      : min < 0 && max > 0
        ? 0
        : min;
  const valPct = ((clamped - min) / span) * 100;
  const neutralPct = ((resolvedNeutral - min) / span) * 100;
  const fillLeft = Math.min(valPct, neutralPct);
  const fillWidth = Math.abs(valPct - neutralPct);
  const showNeutralDot = resolvedNeutral > min && resolvedNeutral < max;

  return (
    <div
      className="relative flex items-center h-6"
      onDoubleClick={() => {
        if (onReset) {
          onReset();
        } else {
          const resetTarget = defaultValue ?? resolvedNeutral;
          onChange(resetTarget);
        }
      }}
    >
      {/* Inactive track */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-0 right-0 h-1 rounded-full bg-md-surface-highest"
      />
      {/* Active track fill from neutral origin */}
      <div
        aria-hidden="true"
        style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
        className="pointer-events-none absolute h-1 rounded-full bg-md-primary"
      />
      {/* Neutral origin dot */}
      {showNeutralDot && (
        <span
          aria-hidden="true"
          style={{ left: `${neutralPct}%` }}
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-md-on-surface-variant/65"
        />
      )}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        aria-label={ariaLabel}
        data-active-axis={dataActiveAxis}
        onPointerDown={onPointerDown}
        onFocus={onFocus}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onBlur={onBlur}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="m3-slider-input relative z-10"
      />
      {children}
    </div>
  );
}

export interface M3SegmentOption<T extends string> {
  id: T;
  label: string;
  activeTone?: 'primary' | 'secondary' | 'warning' | 'tertiary';
}

interface M3SegmentedBarProps<T extends string> {
  options: ReadonlyArray<M3SegmentOption<T>>;
  value: T;
  onChange: (next: T) => void;
  className?: string;
  size?: 'sm' | 'md';
  mono?: boolean;
}

/**
 * Google Material Design 3 Connected Segmented Button Group (pill-shaped shell).
 */
export function M3SegmentedBar<T extends string>({
  options,
  value,
  onChange,
  className = '',
  size = 'md',
  mono = false,
}: M3SegmentedBarProps<T>) {
  return (
    <div
      className={`grid gap-0.5 p-1 rounded-full bg-md-surface-container border border-md-outline-variant/75 ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        const tone = opt.activeTone ?? 'secondary';
        const activeCls =
          tone === 'primary'
            ? 'bg-md-primary text-md-on-primary md-elevation-1'
            : tone === 'tertiary'
              ? 'bg-md-tertiary-container text-md-on-tertiary-container md-elevation-1'
              : tone === 'warning'
                ? 'bg-md-warning-container text-md-on-warning-container md-elevation-1'
                : 'bg-md-secondary-container text-md-on-secondary-container md-elevation-1';

        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`${
              size === 'sm' ? 'min-h-[30px] px-2 py-1 text-[11px]' : 'min-h-[36px] px-3 py-1.5 text-xs'
            } ${mono ? 'font-mono tabular-nums' : 'font-medium'} rounded-full transition-all duration-150 cursor-pointer whitespace-nowrap truncate flex items-center justify-center ${
              active
                ? activeCls
                : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/60'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
