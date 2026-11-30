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
    <div className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface-elevated/90 backdrop-blur-md px-2 py-1 shadow-glass">
      {REACTIONS.map((item) => (
        <button
          key={item.type}
          type="button"
          onClick={() => onReact(item.type)}
          aria-label={`Thả biểu cảm ${item.label}`}
          className="flex h-8 w-8 items-center justify-center rounded-full text-base transition-transform duration-150 hover:scale-125 hover:bg-glass-hover active:scale-95 cursor-pointer"
        >
          {item.emoji}
        </button>
      ))}
    </div>
  );
}
