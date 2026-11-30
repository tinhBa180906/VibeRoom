import { cn } from '@/lib/utils';

export type AvatarStatus = 'online' | 'listening' | 'offline';
export type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps {
  src?: string;
  name: string;
  status?: AvatarStatus;
  size?: AvatarSize;
  isHost?: boolean;
  className?: string;
}

const sizeMap: Record<AvatarSize, string> = {
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-11 w-11 text-sm',
};

const statusDotMap: Record<AvatarStatus, string> = {
  online: 'bg-success',
  listening: 'bg-primary animate-pulse',
  offline: 'bg-text-subtle',
};

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function Avatar({ src, name, status, size = 'md', isHost, className }: AvatarProps) {
  return (
    <div className={cn('relative inline-flex shrink-0', className)}>
      <div
        className={cn(
          'relative flex items-center justify-center overflow-hidden rounded-full border bg-surface-elevated font-semibold text-text-primary',
          isHost ? 'border-accent ring-2 ring-accent/30' : 'border-border-strong',
          sizeMap[size],
        )}
        title={name}
      >
        {src ? (
          <img src={src} alt={name} className="h-full w-full object-cover" />
        ) : (
          <span>{getInitials(name)}</span>
        )}
      </div>
      {status && (
        <span
          aria-label={`Status: ${status}`}
          className={cn(
            'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface',
            statusDotMap[status],
          )}
        />
      )}
    </div>
  );
}
