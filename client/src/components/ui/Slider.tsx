import * as React from 'react';
import { cn } from '@/lib/utils';

export interface SliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  onChange?: (value: number) => void;
  accentColor?: 'primary' | 'accent';
  ariaLabel?: string;
  className?: string;
}

export function Slider({
  value,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  onChange,
  accentColor = 'primary',
  ariaLabel,
  className,
}: SliderProps) {
  const pct = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;

  return (
    <div
      className={cn(
        'relative flex h-5 w-full items-center select-none group',
        disabled && 'opacity-50 cursor-not-allowed',
        className,
      )}
    >
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
        <div
          className={cn(
            'h-full rounded-full transition-all duration-75',
            accentColor === 'accent' ? 'bg-accent' : 'bg-primary',
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div
        className={cn(
          'pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-background shadow transition-transform duration-100',
          'group-hover:scale-110',
          accentColor === 'accent' ? 'bg-accent' : 'bg-primary-hover',
        )}
        style={{ left: `${pct}%` }}
      />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange?.(Number(e.target.value))}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
    </div>
  );
}
