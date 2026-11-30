export interface ReactionBarProps {
  onReact: (emoji: string) => void;
}

const REACTIONS = ['🎧', '🔥', '💜', '☕', '✨'];

export function ReactionBar({ onReact }: ReactionBarProps) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface-elevated/90 backdrop-blur-md px-2 py-1 shadow-glass">
      {REACTIONS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => onReact(emoji)}
          aria-label={`Thả biểu cảm ${emoji}`}
          className="flex h-8 w-8 items-center justify-center rounded-full text-base transition-transform duration-150 hover:scale-125 hover:bg-glass-hover active:scale-95 cursor-pointer"
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
