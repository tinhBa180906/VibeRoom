import { useEffect, useRef, useState } from 'react';
import { MOOD_REACTIONS } from '@/components/features/room/reactionMeta';
import { Tooltip } from '@/components/ui';
import { useLiquidSheen } from '@/hooks/useLiquidSheen';
import { ReactionType } from '@/services/socket';

export interface ReactionBarProps {
  onReact: (reactionType: ReactionType) => void;
}

interface RippleInstance {
  id: number;
  type: ReactionType;
}

export function ReactionBar({ onReact }: ReactionBarProps) {
  const dockSheen = useLiquidSheen<HTMLDivElement>();
  const [ripples, setRipples] = useState<RippleInstance[]>([]);
  const seqRef = useRef(1);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const handleMoodClick = (type: ReactionType) => {
    onReact(type);
    const id = seqRef.current++;
    setRipples((prev) => [...prev.slice(-6), { id, type }]);

    const timer = setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
      timersRef.current.delete(timer);
    }, 460);
    timersRef.current.add(timer);
  };

  return (
    <div
      {...dockSheen}
      className="liquid-glass-dock liquid-sheen-surface inline-flex items-center rounded-full px-2 py-1.5 transition-all duration-300"
    >
      <div className="relative z-[1] flex items-center gap-1">
        {MOOD_REACTIONS.map((item) => {
          const { Icon } = item;
          const buttonRipples = ripples.filter((r) => r.type === item.type);

          return (
            <Tooltip key={item.type} side="top" content={item.label}>
              <button
                type="button"
                onClick={() => handleMoodClick(item.type)}
                aria-label={`Thả biểu cảm ${item.label}`}
                className="group/mood relative flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-full text-white/60 transition-all duration-200 hover:-translate-y-0.5 hover:scale-110 hover:text-white active:scale-90 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40 cursor-pointer"
              >
                {/* Ambient Mood Halo on Hover */}
                <span
                  aria-hidden="true"
                  style={{
                    background: `radial-gradient(circle, ${item.glowColor} 0%, transparent 72%)`,
                  }}
                  className="pointer-events-none absolute -inset-1 rounded-full opacity-0 blur-md transition-opacity duration-300 group-hover/mood:opacity-100"
                />

                {/* Subtle Glass Cushion on Hover */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0.5 rounded-full bg-white/[0.06] opacity-0 ring-1 ring-white/[0.12] transition-opacity duration-200 group-hover/mood:opacity-100"
                />

                {/* Micro-Ripple Pulse Rings on Click */}
                {buttonRipples.map((rp) => (
                  <span
                    key={rp.id}
                    aria-hidden="true"
                    style={{ borderColor: item.sparkleColor }}
                    className="pointer-events-none absolute inset-0.5 rounded-full border animate-mood-ripple"
                  />
                ))}

                <Icon
                  strokeWidth={1.65}
                  className="relative z-10 h-[17px] w-[17px] transition-all duration-200 group-hover/mood:drop-shadow-[0_0_8px_rgba(255,255,255,0.6)]"
                />
              </button>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}
