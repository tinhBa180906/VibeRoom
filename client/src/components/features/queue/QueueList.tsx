import { useState } from 'react';
import { ArrowBigUp, Link2, Music, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Input, ScrollArea } from '@/components/ui';
import { cn } from '@/lib/utils';
import { MockQueueItem } from '@/types/ui';

export interface QueueListProps {
  items: MockQueueItem[];
  isHost: boolean;
  onToggleUpvote: (id: string) => void;
  onAddTrack: (url: string) => void;
  onRemoveTrack: (id: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function QueueList({
  items,
  isHost,
  onToggleUpvote,
  onAddTrack,
  onRemoveTrack,
}: QueueListProps) {
  const [trackUrl, setTrackUrl] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = trackUrl.trim();
    if (!trimmed) return;
    onAddTrack(trimmed);
    setTrackUrl('');
  };

  return (
    <div className="flex h-full flex-col min-h-0">
      {/* Add URL Form */}
      <form onSubmit={handleSubmit} className="p-3 border-b border-border space-y-2">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-text-subtle" />
            <Input
              value={trackUrl}
              onChange={(e) => setTrackUrl(e.target.value)}
              placeholder="Dán link YouTube / SoundCloud..."
              aria-label="Link bài hát YouTube hoặc SoundCloud"
              className="h-9 pl-8 text-xs"
            />
          </div>
          <Button type="submit" variant="primary" size="sm" className="h-9 px-3 shrink-0">
            <Plus className="h-4 w-4" />
            Thêm
          </Button>
        </div>
        <p className="text-[11px] text-text-subtle">
          Tối đa 3 bài đang chờ cho mỗi thành viên. Bài nhiều upvote sẽ được ưu tiên.
        </p>
      </form>

      {/* Queue Items */}
      <ScrollArea className="flex-1 p-3 space-y-2">
        {items.map((item) => {
          const isPlaying = item.status === 'PLAYING';
          return (
            <div
              key={item.id}
              className={cn(
                'group flex items-start gap-2.5 rounded-lg border p-2.5 transition-colors',
                isPlaying
                  ? 'border-primary/40 bg-primary/10'
                  : 'border-border bg-background/45 hover:bg-glass',
              )}
            >
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-elevated border border-border">
                <Music className={cn('h-4 w-4', isPlaying ? 'text-primary-hover' : 'text-text-muted')} />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5">
                  {isPlaying && (
                    <Badge variant="primary" className="text-[10px] px-1.5 py-0">
                      Đang phát
                    </Badge>
                  )}
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                    {item.sourceType}
                  </Badge>
                </div>
                <p className="truncate text-xs font-medium text-text-primary">{item.title}</p>
                <div className="flex items-center gap-2 text-[11px] text-text-muted">
                  <span className="truncate">Bởi {item.addedBy}</span>
                  <span>•</span>
                  <span className="font-mono">{formatDuration(item.durationSec)}</span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {!isPlaying && (
                  <button
                    type="button"
                    onClick={() => onToggleUpvote(item.id)}
                    aria-label="Upvote bài hát"
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-mono transition-colors cursor-pointer',
                      item.hasUpvoted
                        ? 'border-accent/50 bg-accent/15 text-accent-hover'
                        : 'border-border bg-surface-elevated text-text-muted hover:text-text-primary',
                    )}
                  >
                    <ArrowBigUp className={cn('h-3.5 w-3.5', item.hasUpvoted && 'fill-accent')} />
                    {item.upvotesCount}
                  </button>
                )}

                {isHost && !isPlaying && (
                  <button
                    type="button"
                    onClick={() => onRemoveTrack(item.id)}
                    aria-label="Xóa khỏi hàng chờ"
                    className="rounded-md p-1.5 text-text-subtle hover:bg-danger/15 hover:text-danger transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </ScrollArea>
    </div>
  );
}
