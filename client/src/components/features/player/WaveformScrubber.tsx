import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface WaveformScrubberProps {
  seed: string;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  canSeek: boolean;
  onSeek: (timeSec: number) => void;
}

const DESKTOP_BAR_COUNT = 68;
const COMPACT_TABLET_BAR_COUNT = 48;
const MOBILE_BAR_COUNT = 36;

function formatWaveformTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  const str = input || 'viberoom-ambient-console';
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

function generateNaturalWaveform(seed: string, count: number): number[] {
  if (!seed) {
    return Array.from({ length: count }, (_, idx) => {
      const t = idx / Math.max(1, count - 1);
      return Number((0.2 + 0.14 * Math.sin(t * Math.PI * 3)).toFixed(3));
    });
  }

  let state = hashSeed(seed);
  const nextRand = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 10000) / 10000;
  };

  const phaseA = nextRand() * Math.PI * 2;
  const phaseB = nextRand() * Math.PI * 2;
  const phaseC = nextRand() * Math.PI * 2;
  const freqA = 2.5 + nextRand() * 2.0;
  const freqB = 6.0 + nextRand() * 4.0;
  const freqC = 13.0 + nextRand() * 6.0;

  return Array.from({ length: count }, (_, idx) => {
    const t = idx / Math.max(1, count - 1);
    const envelope = 0.34 + 0.66 * Math.pow(Math.sin(Math.PI * t), 0.45);
    const wave =
      0.52 +
      0.22 * Math.sin(t * Math.PI * freqA + phaseA) +
      0.16 * Math.sin(t * Math.PI * freqB + phaseB) +
      0.1 * Math.cos(t * Math.PI * freqC + phaseC);
    const transient = 0.72 + nextRand() * 0.46;
    const raw = envelope * wave * transient;
    return Number(Math.min(1, Math.max(0.18, raw)).toFixed(3));
  });
}

function resolveBarCountForWidth(widthPx: number): number {
  if (widthPx <= 0) {
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      return MOBILE_BAR_COUNT;
    }
    return DESKTOP_BAR_COUNT;
  }
  if (widthPx < 280) return MOBILE_BAR_COUNT;
  if (widthPx < 420) return COMPACT_TABLET_BAR_COUNT;
  return DESKTOP_BAR_COUNT;
}

export function WaveformScrubber({
  seed,
  currentTime,
  duration,
  isPlaying,
  canSeek,
  onSeek,
}: WaveformScrubberProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [barCount, setBarCount] = useState<number>(() => resolveBarCountForWidth(0));

  useEffect(() => {
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const update = (w: number) => {
      const next = resolveBarCountForWidth(w);
      setBarCount((prev) => (prev === next ? prev : next));
    };

    update(el.getBoundingClientRect().width);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        update(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const amplitudes = useMemo(
    () => generateNaturalWaveform(seed, barCount),
    [seed, barCount],
  );

  const interactive = canSeek && duration > 0;
  const playbackRatio =
    duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const effectiveRatio = dragRatio ?? playbackRatio;

  const activeBarIdx =
    duration > 0
      ? Math.min(barCount - 1, Math.max(0, Math.floor(effectiveRatio * barCount)))
      : -1;

  const previewRatio = dragRatio ?? hoverRatio;
  const hoverBarIdx =
    interactive && previewRatio !== null
      ? Math.min(barCount - 1, Math.max(0, Math.floor(previewRatio * barCount)))
      : -1;

  const computePointerRatio = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const ratio = computePointerRatio(e.clientX);
    setDragRatio(ratio);
    setHoverRatio(ratio);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const ratio = computePointerRatio(e.clientX);
    setHoverRatio(ratio);
    if (dragRatio !== null) {
      setDragRatio(ratio);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || dragRatio === null) return;
    const finalRatio = computePointerRatio(e.clientX);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragRatio(null);
    onSeek(finalRatio * duration);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragRatio(null);
    setHoverRatio(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const step = 5;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSeek(Math.min(duration, currentTime + step));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSeek(Math.max(0, currentTime - step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onSeek(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      onSeek(duration);
    }
  };

  const previewTimeSec = previewRatio !== null ? previewRatio * duration : 0;
  const clampedTooltipLeftPct =
    previewRatio !== null ? Math.min(94, Math.max(6, previewRatio * 100)) : 50;

  return (
    <div className="flex w-full min-w-0 items-center gap-2 sm:gap-3 select-none">
      {/* Elapsed Time */}
      <span
        style={{ fontVariantNumeric: 'tabular-nums' }}
        className="w-9 sm:w-10 text-right font-mono tabular-nums text-[10.5px] sm:text-[11px] tracking-wider text-white/60 shrink-0"
      >
        {formatWaveformTime(dragRatio !== null ? dragRatio * duration : currentTime)}
      </span>

      {/* Interactive Luminous Waveform Strip (44px vertical touch target on mobile, never overflows horizontally) */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={interactive ? 0 : -1}
        aria-label="Thanh sóng âm tiến trình bài hát"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration || 0)}
        aria-valuenow={Math.round(currentTime)}
        aria-valuetext={formatWaveformTime(currentTime)}
        aria-disabled={!interactive}
        title={!canSeek && duration > 0 ? 'Chỉ Chủ phòng mới có quyền tua bài hát' : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={() => {
          if (dragRatio === null) setHoverRatio(null);
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          'group/wave relative flex h-11 sm:h-8 min-w-0 flex-1 items-center rounded-lg focus:outline-none focus-visible:ring-1 focus-visible:ring-white/35',
          interactive ? 'cursor-pointer touch-none' : 'cursor-default',
        )}
      >
        {/* Hover / Scrub MM:SS Glass Pill */}
        {interactive && previewRatio !== null && (
          <div
            style={{ left: `${clampedTooltipLeftPct}%` }}
            className="pointer-events-none absolute -top-5 sm:-top-6 z-30 -translate-x-1/2 rounded-full border border-white/20 bg-black/80 px-2 py-0.5 font-mono tabular-nums text-[10px] font-medium text-white shadow-[0_4px_14px_rgba(0,0,0,0.5)] backdrop-blur-md"
          >
            {formatWaveformTime(previewTimeSec)}
          </div>
        )}

        <div className="flex h-6 w-full min-w-0 items-center justify-between gap-[1.5px] sm:gap-[2px]">
          {amplitudes.map((amp, idx) => {
            const isPlayhead = duration > 0 && idx === activeBarIdx;
            const isPlayed = duration > 0 && idx < activeBarIdx;
            const isForwardPreview =
              hoverBarIdx > activeBarIdx && idx > activeBarIdx && idx <= hoverBarIdx;
            const isBackwardDimmed =
              hoverBarIdx >= 0 &&
              hoverBarIdx < activeBarIdx &&
              idx > hoverBarIdx &&
              idx <= activeBarIdx;
            const isNearPlayhead =
              isPlayed && !isBackwardDimmed && activeBarIdx - idx <= 3;

            const cursorDist = hoverBarIdx >= 0 ? Math.abs(idx - hoverBarIdx) : 99;
            const tactileBoost =
              cursorDist === 0 ? 1.16 : cursorDist === 1 ? 1.09 : cursorDist === 2 ? 1.04 : 1;
            const heightPct = Math.min(100, Math.max(18, Math.round(amp * 100 * tactileBoost)));

            const barDynamicStyle: React.CSSProperties = {
              height: `${heightPct}%`,
              ...(isPlayhead
                ? {
                    backgroundColor: 'var(--vibe-accent, #ffffff)',
                    boxShadow:
                      '0 0 12px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.85), 0 0 4px rgba(255, 255, 255, 0.8)',
                  }
                : isPlayed && !isBackwardDimmed
                  ? {
                      background:
                        'linear-gradient(to top, rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.78), var(--vibe-accent, #ffffff))',
                      boxShadow: isNearPlayhead
                        ? '0 0 8px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.65)'
                        : '0 0 4px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.25)',
                    }
                  : isBackwardDimmed
                    ? {
                        backgroundColor: 'rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.42)',
                      }
                    : isForwardPreview
                      ? {
                          backgroundColor: 'rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.45)',
                        }
                      : undefined),
            };

            return (
              <span
                key={idx}
                style={barDynamicStyle}
                className={cn(
                  'min-w-[1.5px] max-w-[3px] flex-1 rounded-full transition-[height,background-color,opacity,box-shadow] duration-200',
                  isPlayhead && isPlaying && 'animate-playhead-pulse',
                  !isPlayhead && !isPlayed && !isForwardPreview && 'bg-white/20',
                )}
              />
            );
          })}
        </div>
      </div>

      {/* Total Duration */}
      <span
        style={{ fontVariantNumeric: 'tabular-nums' }}
        className="w-9 sm:w-10 font-mono tabular-nums text-[10.5px] sm:text-[11px] tracking-wider text-white/60 shrink-0"
      >
        {formatWaveformTime(duration)}
      </span>
    </div>
  );
}
