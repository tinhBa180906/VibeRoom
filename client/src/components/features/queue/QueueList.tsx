import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowBigUp,
  ArrowDown,
  ArrowUp,
  Disc3,
  Link2,
  Loader2,
  Music,
  Plus,
  Trash2,
} from 'lucide-react';
import { Badge, Button, Input, ScrollArea } from '@/components/ui';
import { cn } from '@/lib/utils';
import { presetService } from '@/services/preset.service';
import { RealtimeQueueItem } from '@/stores/roomStore';
import { GENRE_FILTERS } from '@/types/ui';

export interface QueueListProps {
  items: RealtimeQueueItem[];
  currentUserId?: string;
  isHost: boolean;
  errorMessage?: string | null;
  onToggleUpvote: (queueItemId: string) => void;
  onAddTrack: (url: string) => void;
  onRemoveTrack: (queueItemId: string) => void;
  onReorderTracks: (orderedItemIds: string[]) => void;
}

function formatDuration(sec: number): string | null {
  if (!Number.isFinite(sec) || sec <= 0 || sec === 180) return null;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function resolveQueueThumbUrl(item: RealtimeQueueItem, useHqFallback: boolean): string | null {
  let base = item.thumbnailUrl ?? null;
  if (!base && item.sourceType !== 'SOUNDCLOUD') {
    try {
      const parsed = new URL(item.trackUrl);
      const host = parsed.hostname.toLowerCase();
      let videoId: string | null = null;
      if (host === 'youtu.be') {
        videoId = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
      } else if (host.includes('youtube.com')) {
        videoId = parsed.searchParams.get('v');
      }
      if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
        base = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
      }
    } catch {
      // Ignore invalid URL
    }
  }
  if (base && useHqFallback && base.includes('/maxresdefault.jpg')) {
    return base.replace('/maxresdefault.jpg', '/hqdefault.jpg');
  }
  return base;
}

export function QueueList({
  items,
  currentUserId,
  isHost,
  errorMessage,
  onToggleUpvote,
  onAddTrack,
  onRemoveTrack,
  onReorderTracks,
}: QueueListProps) {
  const [trackUrl, setTrackUrl] = useState('');
  const [view, setView] = useState<'queue' | 'presets'>('queue');
  const [presetGenre, setPresetGenre] = useState<string>('Tất cả');
  const [failedThumbIds, setFailedThumbIds] = useState<Set<string>>(() => new Set());

  const markThumbFallback = (id: string) => {
    setFailedThumbIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const { data: presets = [], isLoading: presetsLoading } = useQuery({
    queryKey: ['presets', presetGenre],
    queryFn: () => presetService.listPresets(presetGenre),
    enabled: view === 'presets',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = trackUrl.trim();
    if (!trimmed) return;
    onAddTrack(trimmed);
    setTrackUrl('');
  };

  const waitingItems = items.filter((i) => i.status === 'WAITING');

  const handleMove = (itemId: string, direction: -1 | 1) => {
    const idx = waitingItems.findIndex((i) => i.id === itemId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= waitingItems.length) return;

    const reordered = [...waitingItems];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    onReorderTracks(reordered.map((i) => i.id));
  };

  return (
    <div className="flex h-full flex-col min-h-0">
      {/* Add URL Form + View Toggle */}
      <div className="p-3 border-b border-border space-y-2.5">
        <form onSubmit={handleSubmit} className="flex gap-2">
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
        </form>

        {/* Quick toggle between Queue and Preset Library */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-border bg-background/60 p-0.5">
            <button
              type="button"
              onClick={() => setView('queue')}
              className={cn(
                'rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                view === 'queue'
                  ? 'bg-surface-elevated text-text-primary'
                  : 'text-text-muted hover:text-text-primary',
              )}
            >
              Đang chờ ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setView('presets')}
              className={cn(
                'inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                view === 'presets'
                  ? 'bg-primary/20 text-primary-hover'
                  : 'text-text-muted hover:text-text-primary',
              )}
            >
              <Disc3 className="h-3 w-3" />
              Kho nhạc mẫu
            </button>
          </div>
          <span className="text-[10px] text-text-subtle">Max 3 bài/người</span>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center gap-1.5 rounded-md border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {view === 'presets' ? (
        <div className="flex flex-1 flex-col min-h-0">
          <div className="flex flex-wrap gap-1 border-b border-border px-3 py-2">
            {GENRE_FILTERS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setPresetGenre(g)}
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer',
                  presetGenre === g
                    ? 'bg-primary/20 border-primary text-primary-hover'
                    : 'bg-surface-elevated border-border text-text-muted hover:text-text-primary',
                )}
              >
                {g}
              </button>
            ))}
          </div>

          <ScrollArea className="flex-1 p-3 space-y-2">
            {presetsLoading ? (
              <div className="flex items-center justify-center py-8 text-xs text-text-muted gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tải kho nhạc mẫu...
              </div>
            ) : presets.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-text-muted">
                Chưa có bài nhạc mẫu nào cho thể loại này.
              </div>
            ) : (
              presets.map((preset) => (
                <div
                  key={preset.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/45 p-2.5 hover:bg-glass transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <Badge variant="primary" className="text-[10px] px-1.5 py-0">
                      {preset.genreTag}
                    </Badge>
                    <p className="truncate text-xs font-medium text-text-primary">{preset.title}</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      onAddTrack(preset.trackUrl);
                      setView('queue');
                    }}
                    className="h-7 px-2.5 text-[11px] shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm
                  </Button>
                </div>
              ))
            )}
          </ScrollArea>
        </div>
      ) : (
        <ScrollArea className="flex-1 p-3 space-y-2">
          {items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center space-y-2 text-xs text-text-muted">
              <p>Hàng chờ đang trống. Dán link YouTube/SoundCloud hoặc chọn từ Kho nhạc mẫu!</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setView('presets')}
                className="h-7 text-xs"
              >
                <Disc3 className="h-3.5 w-3.5 text-primary-hover" />
                Mở Kho nhạc mẫu
              </Button>
            </div>
          ) : (
            items.map((item) => {
              const isPlaying = item.status === 'PLAYING';
              const hasUpvoted = Boolean(
                currentUserId && item.votes?.some((v) => v.userId === currentUserId),
              );
              const waitingIndex = waitingItems.findIndex((w) => w.id === item.id);

              const thumbUrl = resolveQueueThumbUrl(item, failedThumbIds.has(item.id));
              const formattedDur = formatDuration(item.durationSec);

              return (
                <div
                  key={item.id}
                  className={cn(
                    'group flex items-start gap-2.5 rounded-xl border p-2.5 transition-colors',
                    isPlaying
                      ? 'border-primary/40 bg-primary/15'
                      : 'border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.06]',
                  )}
                >
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/[0.06] ring-1 ring-white/10">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={item.trackTitle}
                        onLoad={(e) => {
                          if (
                            e.currentTarget.naturalWidth <= 120 &&
                            thumbUrl.includes('/maxresdefault.jpg')
                          ) {
                            markThumbFallback(item.id);
                          }
                        }}
                        onError={() => markThumbFallback(item.id)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Music
                        className={cn(
                          'h-4 w-4',
                          isPlaying ? 'text-primary-hover' : 'text-text-muted',
                        )}
                      />
                    )}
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
                    <p className="truncate text-xs font-medium text-text-primary">
                      {item.trackTitle}
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-text-muted">
                      <span className="truncate">Bởi @{item.user?.username ?? 'member'}</span>
                      {formattedDur && (
                        <>
                          <span>•</span>
                          <span className="font-mono">{formattedDur}</span>
                        </>
                      )}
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
                          hasUpvoted
                            ? 'border-accent/50 bg-accent/15 text-accent-hover'
                            : 'border-border bg-surface-elevated text-text-muted hover:text-text-primary',
                        )}
                      >
                        <ArrowBigUp className={cn('h-3.5 w-3.5', hasUpvoted && 'fill-accent')} />
                        {item.upvotesCount}
                      </button>
                    )}

                    {isHost && !isPlaying && (
                      <div className="flex items-center">
                        <button
                          type="button"
                          disabled={waitingIndex <= 0}
                          onClick={() => handleMove(item.id, -1)}
                          aria-label="Đẩy bài lên"
                          className="rounded p-1 text-text-subtle hover:text-text-primary disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={waitingIndex < 0 || waitingIndex >= waitingItems.length - 1}
                          onClick={() => handleMove(item.id, 1)}
                          aria-label="Đẩy bài xuống"
                          className="rounded p-1 text-text-subtle hover:text-text-primary disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveTrack(item.id)}
                          aria-label="Xóa khỏi hàng chờ"
                          className="rounded-md p-1 text-text-subtle hover:bg-danger/15 hover:text-danger transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </ScrollArea>
      )}
    </div>
  );
}
