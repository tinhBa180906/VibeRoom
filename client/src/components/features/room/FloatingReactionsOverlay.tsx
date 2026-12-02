import React from 'react';
import { resolveMoodReactionMeta } from '@/components/features/room/reactionMeta';
import { FloatingReactionItem } from '@/stores/roomStore';

export interface FloatingReactionsOverlayProps {
  reactions: FloatingReactionItem[];
}

export function FloatingReactionsOverlay({ reactions }: FloatingReactionsOverlayProps) {
  if (reactions.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden select-none z-20">
      {reactions.map((item) => {
        const meta = resolveMoodReactionMeta(item.reactionType);
        const { Icon } = meta;
        const cssVars = {
          left: `${item.leftPct}%`,
          animationDuration: `${item.durationMs}ms`,
          '--sway-x': `${item.swayPx}px`,
          '--tilt-deg': `${item.tiltDeg}deg`,
        } as React.CSSProperties;

        return (
          <div
            key={item.id}
            style={cssVars}
            aria-hidden="true"
            className="animate-mood-float-wave absolute bottom-16 -translate-x-1/2"
          >
            <div className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/[0.08] backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.28)]">
              {/* Soft Ambient Mood Halo */}
              <span
                style={{ background: meta.glowColor }}
                className="pointer-events-none absolute -inset-1.5 rounded-full blur-md"
              />

              {/* Orbiting Micro-Starlight Specks */}
              <span
                style={{ backgroundColor: meta.sparkleColor }}
                className="pointer-events-none absolute -right-1 -top-0.5 h-1.5 w-1.5 rounded-full shadow-[0_0_6px_rgba(255,255,255,0.9)]"
              />
              <span
                style={{ backgroundColor: meta.sparkleColor }}
                className="pointer-events-none absolute -bottom-0.5 -left-1 h-1 w-1 rounded-full opacity-80 shadow-[0_0_5px_rgba(255,255,255,0.85)]"
              />

              <Icon
                strokeWidth={1.7}
                className="relative z-10 h-4 w-4 text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.7)]"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
