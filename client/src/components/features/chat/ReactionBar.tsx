import { ReactionType } from '@/services/socket';

export interface ReactionBarProps {
  onReact: (reactionType: ReactionType) => void;
}

const REACTIONS: Array<{ type: ReactionType; emoji: string; label: string }> = [
  { type: 'HEADPHONES', emoji: '🎧', label: 'Chill' },
  { type: 'FIRE', emoji: '🔥', label: 'Cháy' },
  { type: 'HEART', emoji: '💜', label: 'Thả tim' },
  { type: 'COFFEE', emoji: '☕', label: 'Cà phê' },
  { type: 'CLAP', emoji: '👏', label: 'Vỗ tay' },
];

export function ReactionBar({ onReact }: ReactionBarProps) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.07] backdrop-blur-xl px-2.5 py-1 shadow-[0_8px_24px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.12)] opacity-75 hover:opacity-100 transition-all duration-200">
      {REACTIONS.map((item) => (
        <button
          key={item.type}
          type="button"
          onClick={() => onReact(item.type)}
          aria-label={`Thả biểu cảm ${item.label}`}
          className="flex h-7 w-7 items-center justify-center rounded-full text-sm transition-all duration-200 hover:-translate-y-0.5 hover:scale-125 hover:bg-white/10 active:scale-95 cursor-pointer"
        >
          {item.emoji}
        </button>
      ))}
    </div>
  );
}
