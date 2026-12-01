import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowBigUp,
  ArrowDown,
  ArrowUp,
  Check,
  Disc3,
  Link2,
  Loader2,
  Music,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Badge, Button, ScrollArea } from '@/components/ui';
import { cn } from '@/lib/utils';
import { presetService } from '@/services/preset.service';
import {
  trackSearchService,
  TrackSearchSource,
  UnifiedTrackSearchItemDto,
} from '@/services/trackSearch.service';
import { RealtimeQueueItem } from '@/stores/roomStore';
import { GENRE_FILTERS } from '@/types/ui';

export interface AddTrackMeta {
  trackTitle?: string;
  thumbnailUrl?: string | null;
  durationSec?: number;
}

export interface QueueListProps {
  items: RealtimeQueueItem[];
  currentUserId?: string;
  isHost: boolean;
  errorMessage?: string | null;
  onToggleUpvote: (queueItemId: string) => void;
  onAddTrack: (url: string, meta?: AddTrackMeta) => void;
  onRemoveTrack: (queueItemId: string) => void;
  onReorderTracks: (orderedItemIds: string[]) => void;
}

const SOURCE_TABS: Array<{ value: TrackSearchSource; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'soundcloud', label: 'SoundCloud' },
];

function formatDuration(sec: number): string | null {
  if (!Number.isFinite(sec) || sec <= 0) return null;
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
  const [inputValue, setInputValue] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [searchSource, setSearchSource] = useState<TrackSearchSource>('all');
  const [view, setView] = useState<'queue' | 'presets'>('queue');
  const [presetGenre, setPresetGenre] = useState<string>('Tất cả');
  const [failedThumbIds, setFailedThumbIds] = useState<Set<string>>(() => new Set());
  const [recentlyAddedIds, setRecentlyAddedIds] = useState<Set<string>>(() => new Set());
  const addedTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  const trimmedInput = inputValue.trim();
  const isDirectUrl = /^https?:\/\//i.test(trimmedInput);
  const isKeywordMode = !isDirectUrl && trimmedInput.length >= 2;

  useEffect(() => {
    const timers = addedTimersRef.current;
    return () => {
      for (const t of timers) clearTimeout(t);
      timers.clear();
    };
  }, []);

  // Debounce 450ms for text search queries
  useEffect(() => {
    if (!isKeywordMode) {
      const clearTimer = setTimeout(() => setDebouncedKeyword(''), 0);
      return () => clearTimeout(clearTimer);
    }
    const timer = setTimeout(() => {
      setDebouncedKeyword(trimmedInput);
    }, 450);
    return () => clearTimeout(timer);
  }, [trimmedInput, isKeywordMode]);

  const {
    data: searchData,
    isLoading: searchLoading,
    isFetching: searchFetching,
  } = useQuery({
    queryKey: ['track-search', debouncedKeyword, searchSource],
    queryFn: ({ signal }) =>
      trackSearchService.searchTracks({
        q: debouncedKeyword,
        source: searchSource,
        limit: 8,
        signal,
      }),
    enabled: isKeywordMode && debouncedKeyword.length >= 2,
    staleTime: 5 * 60 * 1000,
    retry: 0,
  });

  const markThumbFallback = (id: string) => {
    setFailedThumbIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const markRecentlyAdded = (id: string) => {
    setRecentlyAddedIds((prev) => new Set(prev).add(id));
    const timer = setTimeout(() => {
      setRecentlyAddedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      addedTimersRef.current.delete(timer);
    }, 1500);
    addedTimersRef.current.add(timer);
  };

  const { data: presets = [], isLoading: presetsLoading } = useQuery({
    queryKey: ['presets', presetGenre],
    queryFn: () => presetService.listPresets(presetGenre),
    enabled: view === 'presets' && !isKeywordMode,
  });

  const handleUrlFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmedInput) return;
    if (isDirectUrl) {
      onAddTrack(trimmedInput);
      setInputValue('');
      setDebouncedKeyword('');
      setView('queue');
      return;
    }
    // Pressing Enter while typing a keyword triggers immediate search without waiting 450ms
    if (trimmedInput.length >= 2) {
      setDebouncedKeyword(trimmedInput);
    }
  };

  const handleAddSearchResult = (item: UnifiedTrackSearchItemDto) => {
    if (recentlyAddedIds.has(item.id)) return;
    markRecentlyAdded(item.id);
    onAddTrack(item.trackUrl, {
      trackTitle: item.title,
      thumbnailUrl: item.thumbnailUrl,
      durationSec: item.durationSec,
    });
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

  const searchItems = searchData?.items ?? [];
  const isWaitingSearch =
    isKeywordMode && (debouncedKeyword !== trimmedInput || searchLoading || searchFetching);

  return (
    <div className="flex h-full flex-col min-h-0">
      {/* Smart Input (Auto-detects Search Keyword vs Direct YouTube/SoundCloud URL) */}
      <div className="p-3 border-b border-white/[0.07] space-y-2.5">
        <form onSubmit={handleUrlFormSubmit} className="flex items-center gap-2">
          <div className="relative flex-1">
            {isDirectUrl ? (
              <Link2 className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/60" />
            ) : (
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/45" />
            )}

            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Tìm tên bài hát hoặc dán link YouTube / SoundCloud..."
              aria-label="Tìm bài hát hoặc dán link YouTube / SoundCloud"
              className="h-9 w-full rounded-xl border border-white/[0.09] bg-white/[0.04] pl-8 pr-8 text-xs text-white placeholder:text-white/38 transition-all hover:bg-white/[0.06] focus:border-white/25 focus:bg-white/[0.07] focus:outline-none"
            />

            {inputValue.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setInputValue('');
                  setDebouncedKeyword('');
                }}
                aria-label="Xóa nội dung tìm kiếm"
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-white/45 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {isDirectUrl && (
            <button
              type="submit"
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-white px-3 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm
            </button>
          )}
        </form>

        {/* Source Filter Tabs when Searching, otherwise Queue / Presets Switch */}
        {isKeywordMode ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {SOURCE_TABS.map((tab) => {
                const active = searchSource === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setSearchSource(tab.value)}
                    className={cn(
                      'rounded-full px-2.5 py-1 text-[11px] transition-all cursor-pointer',
                      active
                        ? 'bg-white font-medium text-zinc-950 shadow-sm'
                        : 'bg-white/[0.04] text-white/60 hover:bg-white/[0.09] hover:text-white',
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setInputValue('');
                setDebouncedKeyword('');
              }}
              className="text-[10.5px] text-white/45 hover:text-white/80 transition-colors cursor-pointer"
            >
              Về hàng chờ ({items.length})
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-white/[0.03] p-0.5">
              <button
                type="button"
                onClick={() => setView('queue')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                  view === 'queue'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-white/55 hover:text-white',
                )}
              >
                Đang chờ ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setView('presets')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                  view === 'presets'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-white/55 hover:text-white',
                )}
              >
                <Disc3 className="h-3 w-3" />
                Kho nhạc mẫu
              </button>
            </div>
            <span className="text-[10px] text-white/40">Max 3 bài/người</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center gap-1.5 rounded-lg border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* Body View: Unified Live Search Results OR Presets OR Room Queue */}
      {isKeywordMode ? (
        <ScrollArea className="flex-1 p-3 space-y-2">
          {isWaitingSearch ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.025] p-2.5 animate-pulse"
                >
                  <div className="h-11 w-11 shrink-0 rounded-lg bg-white/[0.07]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-3/4 rounded bg-white/[0.08]" />
                    <div className="h-2.5 w-1/2 rounded bg-white/[0.05]" />
                  </div>
                  <div className="h-8 w-8 shrink-0 rounded-full bg-white/[0.07]" />
                </div>
              ))}
            </div>
          ) : searchItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.1] bg-white/[0.02] p-6 text-center space-y-2">
              <p className="text-xs font-medium text-white/75">
                Không tìm thấy kết quả phù hợp cho &ldquo;{debouncedKeyword}&rdquo;
              </p>
              <p className="text-[11px] text-white/45">
                {searchData?.sourcesStatus.soundcloud === 'error' && searchSource === 'soundcloud'
                  ? 'Nguồn SoundCloud đang phản hồi chậm — hãy thử chuyển sang tab Tất cả hoặc YouTube.'
                  : 'Hãy thử gõ tên bài hát kèm nghệ sĩ hoặc dán trực tiếp đường dẫn nhạc.'}
              </p>
            </div>
          ) : (
            searchItems.map((track) => {
              const isAdded = recentlyAddedIds.has(track.id);
              const thumbBroken = failedThumbIds.has(track.id);
              const durText = formatDuration(track.durationSec);

              return (
                <div
                  key={track.id}
                  className="group flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.03] p-2 transition-colors hover:border-white/15 hover:bg-white/[0.055]"
                >
                  <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/[0.06] ring-1 ring-white/10">
                    {track.thumbnailUrl && !thumbBroken ? (
                      <img
                        src={track.thumbnailUrl}
                        alt={track.title}
                        loading="lazy"
                        onError={() => markThumbFallback(track.id)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Music className="h-4 w-4 text-white/45" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="line-clamp-1 text-[13px] font-medium leading-snug text-white">
                      {track.title}
                    </p>
                    <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-white/50">
                      <span
                        className={cn(
                          'shrink-0 rounded px-1.5 py-0 text-[9.5px] font-semibold tracking-wide border backdrop-blur-md',
                          track.source === 'YOUTUBE'
                            ? 'border-rose-400/25 bg-rose-500/15 text-rose-200'
                            : 'border-amber-400/25 bg-orange-500/15 text-amber-200',
                        )}
                      >
                        {track.source === 'YOUTUBE' ? 'YT' : 'SC'}
                      </span>
                      <span className="truncate">{track.artist}</span>
                      {durText && (
                        <>
                          <span className="text-white/25">·</span>
                          <span className="shrink-0 font-mono tabular-nums text-[10.5px] text-white/45">
                            {durText}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isAdded}
                    onClick={() => handleAddSearchResult(track)}
                    aria-label={isAdded ? 'Đã thêm vào hàng chờ' : `Thêm ${track.title} vào hàng chờ`}
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-all duration-200 cursor-pointer',
                      isAdded
                        ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300 pointer-events-none scale-105'
                        : 'border-white/15 bg-white/[0.08] text-white hover:border-white hover:bg-white hover:text-zinc-950 active:scale-95',
                    )}
                  >
                    {isAdded ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                  </button>
                </div>
              );
            })
          )}
        </ScrollArea>
      ) : view === 'presets' ? (
        <div className="flex flex-1 flex-col min-h-0">
          <div className="flex flex-wrap gap-1 border-b border-white/[0.06] px-3 py-2">
            {GENRE_FILTERS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setPresetGenre(g)}
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer',
                  presetGenre === g
                    ? 'border-white bg-white text-zinc-950'
                    : 'border-white/[0.08] bg-white/[0.04] text-white/60 hover:text-white',
                )}
              >
                {g}
              </button>
            ))}
          </div>

          <ScrollArea className="flex-1 p-3 space-y-2">
            {presetsLoading ? (
              <div className="flex items-center justify-center py-8 text-xs text-white/50 gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tải kho nhạc mẫu...
              </div>
            ) : presets.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/[0.1] p-6 text-center text-xs text-white/50">
                Chưa có bài nhạc mẫu nào cho thể loại này.
              </div>
            ) : (
              presets.map((preset) => (
                <div
                  key={preset.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.03] p-2.5 hover:bg-white/[0.06] transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <Badge
                      variant="outline"
                      className="border-white/15 bg-white/[0.05] text-[10px] px-1.5 py-0 text-white/75"
                    >
                      {preset.genreTag}
                    </Badge>
                    <p className="truncate text-xs font-medium text-white">{preset.title}</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      onAddTrack(preset.trackUrl, {
                        trackTitle: preset.title,
                        thumbnailUrl: preset.thumbnailUrl,
                      });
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
            <div className="rounded-xl border border-dashed border-white/[0.1] bg-white/[0.02] p-6 text-center space-y-2 text-xs text-white/50">
              <p>
                Hàng chờ đang trống. Gõ tên bài hát vào ô trên để tìm ngay trên YouTube &amp;
                SoundCloud!
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setView('presets')}
                className="h-7 text-xs"
              >
                <Disc3 className="h-3.5 w-3.5 text-white/80" />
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
              const formattedDur = item.durationSec !== 180 ? formatDuration(item.durationSec) : null;

              return (
                <div
                  key={item.id}
                  className={cn(
                    'group flex items-start gap-2.5 rounded-xl border p-2.5 transition-colors',
                    isPlaying
                      ? 'border-white/25 bg-white/[0.09]'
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
                          isPlaying ? 'text-white' : 'text-white/50',
                        )}
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      {isPlaying && (
                        <span className="rounded-full bg-white px-1.5 py-0 text-[9.5px] font-semibold text-zinc-950">
                          Đang phát
                        </span>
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
                          <span className="font-mono tabular-nums">{formattedDur}</span>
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
                            ? 'border-white/35 bg-white/[0.14] text-white'
                            : 'border-white/10 bg-white/[0.04] text-white/60 hover:text-white',
                        )}
                      >
                        <ArrowBigUp className={cn('h-3.5 w-3.5', hasUpvoted && 'fill-white')} />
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
