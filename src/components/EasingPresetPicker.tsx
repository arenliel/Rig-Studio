import React from 'react';
import { EASING_PRESETS, type EasingPreset } from '../rig/sceneLocksAndEasing';

interface EasingPresetPickerProps {
  label?: string;
  value?: EasingPreset;
  onChange: (preset: EasingPreset) => void;
}

export const EasingPresetPicker: React.FC<EasingPresetPickerProps> = ({
  label = 'Curva de transición',
  value,
  onChange,
}) => {
  const active = value ?? 'easeOut';
  return (
    <div className="space-y-1">
      <div className="text-[11px] text-md-on-surface-variant font-medium">{label}</div>
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
        {EASING_PRESETS.map((preset) => {
          const isSelected = active === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(preset.id)}
              title={preset.hint}
              className={`p-1.5 rounded border flex flex-col items-center gap-0.5 cursor-pointer transition-colors ${
                isSelected
                  ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                  : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:bg-md-surface-container hover:text-md-on-surface'
              }`}
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
                <path
                  d="M 2 20 L 22 20 M 2 4 L 2 20"
                  stroke="currentColor"
                  strokeWidth="1"
                  opacity="0.25"
                  fill="none"
                />
                <path
                  d={preset.svgPath}
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </svg>
              <span className="text-[9px] font-medium leading-none">{preset.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
