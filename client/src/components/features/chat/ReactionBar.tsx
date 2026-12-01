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
    <div className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.06] bg-white/[0.04] backdrop-blur-md px-2 py-0.5 opacity-65 hover:opacity-100 transition-opacity duration-200">
      {REACTIONS.map((item) => (
        <button
          key={item.type}
          type="button"
          onClick={() => onReact(item.type)}
          aria-label={`Thả biểu cảm ${item.label}`}
          className="flex h-7 w-7 items-center justify-center rounded-full text-sm transition-transform duration-150 hover:scale-125 hover:bg-white/10 active:scale-95 cursor-pointer"
        >
          {item.emoji}
        </button>
      ))}
    </div>
  );
}
