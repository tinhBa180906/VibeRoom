import { useEffect, useMemo, useRef, useState } from 'react';
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  Modifier,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowBigUp,
  Check,
  Disc3,
  GripVertical,
  Link2,
  Loader2,
  Music,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Badge, Button, ScrollArea, Tooltip } from '@/components/ui';
import { useLiquidSheen } from '@/hooks/useLiquidSheen';
import { cn } from '@/lib/utils';
import { presetService } from '@/services/preset.service';
import {
  trackSearchService,
  TrackSearchSource,
  UnifiedTrackSearchItemDto,
} from '@/services/trackSearch.service';
import { RealtimeQueueItem } from '@/stores/roomStore';
import { GENRE_FILTERS } from '@/types/ui';
import { getArtworkCandidates, isYouTubeHqFallbackUrl } from '@/utils/artwork';

export interface AddTrackMeta {
  trackTitle?: string;
  thumbnailUrl?: string | null;
  durationSec?: number;
}

export interface ReorderQueueCallbacks {
  onSuccess?: () => void;
  onError?: (message: string) => void;
}

export interface QueueListProps {
  items: RealtimeQueueItem[];
  currentUserId?: string;
  isHost: boolean;
  errorMessage?: string | null;
  onToggleUpvote: (queueItemId: string) => void;
  onAddTrack: (url: string, meta?: AddTrackMeta) => void;
  onRemoveTrack: (queueItemId: string) => void;
  onReorderTracks: (orderedItemIds: string[], callbacks?: ReorderQueueCallbacks) => void;
}

const SOURCE_TABS: Array<{ value: TrackSearchSource; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'soundcloud', label: 'SoundCloud' },
];

const restrictToVerticalAxis: Modifier = ({ transform }) => ({
  ...transform,
  x: 0,
});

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

interface TopResultCardProps {
  track: UnifiedTrackSearchItemDto;
  isAdded: boolean;
  onAdd: (track: UnifiedTrackSearchItemDto) => void;
}

function TopResultCard({ track, isAdded, onAdd }: TopResultCardProps) {
  const cardSheen = useLiquidSheen<HTMLDivElement>();
  const [thumbStage, setThumbStage] = useState<'primary' | 'fallback' | 'broken'>('primary');

  const candidates = getArtworkCandidates(track.trackUrl, track.thumbnailUrl, track.source);
  const displayThumb =
    thumbStage === 'broken'
      ? null
      : thumbStage === 'fallback'
        ? candidates.fallback
        : candidates.primary;
  const isHqThumb = isYouTubeHqFallbackUrl(displayThumb);
  const durText = formatDuration(track.durationSec);

  const handleThumbError = () => {
    if (thumbStage === 'primary' && candidates.fallback && candidates.fallback !== candidates.primary) {
      setThumbStage('fallback');
    } else {
      setThumbStage('broken');
    }
  };

  return (
    <div
      {...cardSheen}
      className="liquid-glass-card liquid-sheen-surface w-[132px] sm:w-[136px] shrink-0 snap-start rounded-2xl p-2 transition-transform duration-200 [@media(hover:hover)]:hover:-translate-y-0.5"
    >
      <div className="relative z-[1]">
        {/* Square Artwork Frame with hqdefault letterbox crop */}
        <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-black/40 ring-1 ring-white/10">
          {displayThumb ? (
            <img
              src={displayThumb}
              alt={track.title}
              loading="lazy"
              onLoad={(e) => {
                if (
                  thumbStage === 'primary' &&
                  e.currentTarget.naturalWidth <= 120 &&
                  displayThumb.includes('/maxresdefault.jpg')
                ) {
                  handleThumbError();
                }
              }}
              onError={handleThumbError}
              className={cn(
                'h-full w-full object-cover object-center transition-transform duration-300',
                isHqThumb && 'scale-[1.35]',
              )}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-white/[0.04]">
              <Music className="h-5 w-5 text-white/40" />
            </div>
          )}

          {/* Top-left Source Badge */}
          <span
            className={cn(
              'pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide backdrop-blur-md',
              track.source === 'YOUTUBE' ? 'text-rose-200' : 'text-amber-200',
            )}
          >
            {track.source === 'YOUTUBE' ? 'YT' : 'SC'}
          </span>

          {/* Bottom-right Quick Add Pill */}
          <button
            type="button"
            disabled={isAdded}
            onClick={() => onAdd(track)}
            aria-label={
              isAdded ? 'Đã thêm vào cuối hàng chờ' : `Thêm ${track.title} vào cuối hàng chờ`
            }
            className={cn(
              'absolute bottom-1.5 right-1.5 flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full transition-all duration-200 cursor-pointer',
              isAdded
                ? 'border border-emerald-400/50 bg-emerald-500/80 text-white pointer-events-none scale-105 shadow-md'
                : 'liquid-glass-pill text-white hover:scale-105 active:scale-95',
            )}
          >
            {isAdded ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Title & Artist/Duration Meta */}
        <div className="mt-2 px-0.5 text-left">
          <p title={track.title} className="line-clamp-1 text-xs font-semibold text-white">
            {track.title}
          </p>
          <p
            title={track.artist}
            className="mt-0.5 line-clamp-1 text-[11px] text-white/55 tabular-nums"
          >
            {track.artist}
            {durText ? ` · ${durText}` : ''}
          </p>
        </div>
      </div>
    </div>
  );
}

interface SortableQueueRowProps {
  item: RealtimeQueueItem;
  waitingIdx: number;
  canReorder: boolean;
  hasUpvoted: boolean;
  thumbUrl: string | null;
  onMarkThumbFallback: (id: string) => void;
  onToggleUpvote: (id: string) => void;
  onRemoveTrack: (id: string) => void;
}

function SortableQueueRow({
  item,
  waitingIdx,
  canReorder,
  hasUpvoted,
  thumbUrl,
  onMarkThumbFallback,
  onToggleUpvote,
  onRemoveTrack,
}: SortableQueueRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
    disabled: !canReorder,
  });

  const isUpNext = waitingIdx === 0;
  const orderBadge = String(waitingIdx + 1).padStart(2, '0');
  const formattedDur = item.durationSec !== 180 ? formatDuration(item.durationSec) : null;

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'group flex items-center gap-2 rounded-xl border p-2 transition-colors select-none',
        isDragging
          ? 'opacity-35 border-dashed border-white/20 bg-white/[0.02]'
          : isUpNext
            ? 'border-white/15 bg-white/[0.055] hover:bg-white/[0.08]'
            : 'border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.06]',
      )}
    >
      {/* Dedicated Drag Handle — touch-none ONLY here so vertical list scrolling works smoothly on mobile */}
      {canReorder && (
        <button
          type="button"
          aria-label={`Kéo để đổi vị trí bài ${item.trackTitle}`}
          {...attributes}
          {...listeners}
          className="-ml-1 flex h-9 w-7 shrink-0 items-center justify-center rounded-lg text-white/35 transition-colors hover:bg-white/[0.06] hover:text-white/85 cursor-grab active:cursor-grabbing touch-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/35"
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}

      {/* Strict FIFO Order Number (01, 02, 03...) */}
      <span
        className={cn(
          'w-5 shrink-0 text-center font-mono tabular-nums text-[11px]',
          isUpNext ? 'font-semibold text-white/85' : 'text-white/35',
        )}
      >
        {orderBadge}
      </span>

      <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/[0.06] ring-1 ring-white/10">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={item.trackTitle}
            draggable={false}
            onLoad={(e) => {
              if (
                e.currentTarget.naturalWidth <= 120 &&
                thumbUrl.includes('/maxresdefault.jpg')
              ) {
                onMarkThumbFallback(item.id);
              }
            }}
            onError={() => onMarkThumbFallback(item.id)}
            className="h-full w-full object-cover pointer-events-none"
          />
        ) : (
          <Music className="h-4 w-4 text-white/45" />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {isUpNext && (
            <span className="shrink-0 rounded-full border border-white/15 bg-white/[0.08] px-1.5 py-0 text-[9px] font-medium text-white/85">
              Phát tiếp theo
            </span>
          )}
          <p className="truncate text-xs font-medium text-white/90">{item.trackTitle}</p>
        </div>

        <div className="flex items-center gap-1.5 text-[10.5px] text-white/45">
          <span className="truncate">@{item.user?.username ?? 'member'}</span>
          {formattedDur && (
            <>
              <span>·</span>
              <span className="font-mono tabular-nums">{formattedDur}</span>
            </>
          )}
        </div>
      </div>

      <div
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className="flex items-center gap-1 shrink-0 cursor-default"
      >
        <button
          type="button"
          onClick={() => onToggleUpvote(item.id)}
          aria-label="Thả tim bài hát"
          className={cn(
            'inline-flex items-center gap-1 rounded-md border px-1.5 py-1 text-[11px] font-mono transition-colors cursor-pointer',
            hasUpvoted
              ? 'border-white/35 bg-white/[0.14] text-white'
              : 'border-white/10 bg-white/[0.04] text-white/55 hover:text-white',
          )}
        >
          <ArrowBigUp className={cn('h-3.5 w-3.5', hasUpvoted && 'fill-white')} />
          {item.upvotesCount}
        </button>

        {canReorder && (
          <Tooltip side="left" content="Xóa khỏi vòng xoay">
            <button
              type="button"
              onClick={() => onRemoveTrack(item.id)}
              aria-label="Xóa khỏi vòng xoay"
              className="rounded-md p-1.5 text-white/40 hover:bg-danger/15 hover:text-danger transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
        )}
      </div>
    </div>
  );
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
  const [queueToast, setQueueToast] = useState<string | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [optimisticWaitingIds, setOptimisticWaitingIds] = useState<string[] | null>(null);

  const addedTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const queueToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const trimmedInput = inputValue.trim();
  const isDirectUrl = /^https?:\/\//i.test(trimmedInput);
  const isKeywordMode = !isDirectUrl && trimmedInput.length >= 2;

  useEffect(() => {
    const timers = addedTimersRef.current;
    return () => {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      if (queueToastTimerRef.current) clearTimeout(queueToastTimerRef.current);
    };
  }, []);

  const triggerQueueToast = (msg: string) => {
    setQueueToast(msg);
    if (queueToastTimerRef.current) clearTimeout(queueToastTimerRef.current);
    queueToastTimerRef.current = setTimeout(() => setQueueToast(null), 2200);
  };

  const showAddedFeedback = () => {
    const msg =
      items.length === 0
        ? 'Đã thêm & phát ngay bài hát đầu tiên'
        : 'Đã xếp bài hát vào cuối hàng chờ';
    triggerQueueToast(msg);
  };

  // Debounce 600ms for text search queries
  useEffect(() => {
    if (!isKeywordMode) {
      const clearTimer = setTimeout(() => setDebouncedKeyword(''), 0);
      return () => clearTimeout(clearTimer);
    }
    const timer = setTimeout(() => {
      setDebouncedKeyword(trimmedInput);
    }, 600);
    return () => clearTimeout(timer);
  }, [trimmedInput, isKeywordMode]);

  const {
    data: searchData,
    isLoading: searchLoading,
    isFetching: searchFetching,
    isError: searchQueryError,
    refetch: refetchSearch,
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
      showAddedFeedback();
      setInputValue('');
      setDebouncedKeyword('');
      setView('queue');
      return;
    }
    if (trimmedInput.length >= 2) {
      setDebouncedKeyword(trimmedInput);
    }
  };

  const handleAddSearchResult = (item: UnifiedTrackSearchItemDto) => {
    if (recentlyAddedIds.has(item.id)) return;
    markRecentlyAdded(item.id);
    showAddedFeedback();
    onAddTrack(item.trackUrl, {
      trackTitle: item.title,
      thumbnailUrl: item.thumbnailUrl,
      durationSec: item.durationSec,
    });
  };

  // Preserve 100% strict FIFO order returned from Backend (never re-sort by upvotes)
  const playingItem = items.find((i) => i.status === 'PLAYING') ?? null;
  const rawWaitingItems = useMemo(
    () => items.filter((i) => i.id !== playingItem?.id),
    [items, playingItem?.id],
  );

  // Merge optimistic drag order seamlessly without snap-back while awaiting server ack
  const waitingItems = useMemo(() => {
    if (!optimisticWaitingIds) return rawWaitingItems;
    const byId = new Map(rawWaitingItems.map((i) => [i.id, i]));
    const ordered: RealtimeQueueItem[] = [];
    const seen = new Set<string>();

    for (const id of optimisticWaitingIds) {
      const found = byId.get(id);
      if (found && !seen.has(id)) {
        seen.add(id);
        ordered.push(found);
      }
    }
    for (const item of rawWaitingItems) {
      if (!seen.has(item.id)) {
        ordered.push(item);
      }
    }
    return ordered;
  }, [rawWaitingItems, optimisticWaitingIds]);

  const activeDragItem = activeDragId
    ? (waitingItems.find((i) => i.id === activeDragId) ?? null)
    : null;
  const activeDragIndex = activeDragItem
    ? waitingItems.findIndex((i) => i.id === activeDragItem.id)
    : -1;

  const handleDragStart = (event: DragStartEvent) => {
    if (!isHost) return;
    setActiveDragId(String(event.active.id));
  };

  const handleDragCancel = () => {
    setActiveDragId(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragId(null);
    if (!isHost) return;

    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = waitingItems.findIndex((i) => i.id === String(active.id));
    const newIndex = waitingItems.findIndex((i) => i.id === String(over.id));
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;

    const reordered = arrayMove(waitingItems, oldIndex, newIndex);
    const nextOrderedIds = reordered.map((i) => i.id);

    setOptimisticWaitingIds(nextOrderedIds);
    onReorderTracks(nextOrderedIds, {
      onSuccess: () => {
        setOptimisticWaitingIds(null);
      },
      onError: (msg) => {
        setOptimisticWaitingIds(null);
        triggerQueueToast(msg);
      },
    });
  };

  const searchItems = searchData?.items ?? [];
  const isWaitingSearch =
    isKeywordMode && (debouncedKeyword !== trimmedInput || searchLoading || searchFetching);
  const isYouTubeSourceError =
    searchQueryError || searchData?.sourcesStatus.youtube === 'error';
  const isSoundCloudSourceError =
    searchQueryError || searchData?.sourcesStatus.soundcloud === 'error';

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
              placeholder="Tìm bài hát hoặc dán link YT / SC..."
              aria-label="Tìm bài hát hoặc dán link YouTube / SoundCloud"
              className="h-10 sm:h-9 w-full rounded-xl border border-white/[0.09] bg-white/[0.04] pl-8 pr-8 text-base sm:text-xs text-white placeholder:text-white/38 transition-all hover:bg-white/[0.06] focus:border-white/25 focus:bg-white/[0.07] focus:outline-none"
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
                        : 'liquid-glass-pill text-white/70 hover:text-white',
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
                Hàng chờ ({items.length})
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

            <Tooltip
              side="bottom"
              align="end"
              content={
                isHost
                  ? 'Chủ phòng thêm nhạc không giới hạn · Tự xoay vòng FIFO'
                  : 'Tối đa 3 bài đang chờ mỗi thành viên'
              }
            >
              <span className="inline-flex items-center gap-1 text-[10px] text-white/45">
                <Repeat className="h-3 w-3 text-white/55" />
                <span>Xoay vòng</span>
              </span>
            </Tooltip>
          </div>
        )}

        {queueToast && !errorMessage && (
          <div className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 py-1.5 text-[11px] text-white/85">
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{queueToast}</span>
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

      {/* Body View: Unified Live Search Results OR Presets OR Circular Room Queue */}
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
            (searchSource === 'youtube' && isYouTubeSourceError) ||
            (searchSource === 'all' && isYouTubeSourceError) ||
            (searchSource === 'soundcloud' && isSoundCloudSourceError) ? (
              <div className="rounded-xl border border-dashed border-white/[0.14] bg-white/[0.03] p-6 text-center space-y-3">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-amber-500/10 ring-1 ring-amber-400/25 text-amber-300">
                  <AlertCircle className="h-4 w-4" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium text-white/85">
                    {searchSource === 'soundcloud'
                      ? 'Không thể kết nối tìm kiếm SoundCloud lúc này'
                      : 'Không thể kết nối tìm kiếm YouTube lúc này'}
                  </p>
                  <p className="text-[11px] text-white/45">
                    Nguồn tìm kiếm tạm phản hồi chậm — nhấn thử lại hoặc dán trực tiếp đường dẫn nhạc.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void refetchSearch()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.1] px-3.5 py-1.5 text-xs font-medium text-white transition-all hover:bg-white hover:text-zinc-950 active:scale-95 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Thử lại
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/[0.1] bg-white/[0.02] p-6 text-center space-y-2">
                <p className="text-xs font-medium text-white/75">
                  Không tìm thấy kết quả phù hợp cho &ldquo;{debouncedKeyword}&rdquo;
                </p>
                <p className="text-[11px] text-white/45">
                  Hãy thử gõ tên bài hát kèm nghệ sĩ hoặc dán trực tiếp đường dẫn nhạc.
                </p>
              </div>
            )
          ) : (
            <>
              {searchSource === 'all' && (isYouTubeSourceError || isSoundCloudSourceError) && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/20 bg-amber-500/[0.08] px-3 py-1.5 text-[11px] text-amber-100/90 backdrop-blur-md">
                  <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span className="truncate">
                      {isYouTubeSourceError
                        ? 'Nguồn YouTube tạm gián đoạn'
                        : 'Nguồn SoundCloud tạm gián đoạn'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void refetchSearch()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10.5px] font-medium text-white transition-colors hover:bg-white hover:text-zinc-950 cursor-pointer"
                  >
                    <RefreshCw className="h-2.5 w-2.5" />
                    Thử lại
                  </button>
                </div>
              )}

              {(() => {
                const showTopCards = searchItems.length >= 2;
                const topResults = showTopCards ? searchItems.slice(0, 3) : [];
                const listResults = showTopCards ? searchItems.slice(3) : searchItems;

                return (
                  <div className="min-w-0 space-y-3">
                    {showTopCards && (
                      <div className="min-w-0">
                        <p className="mb-2 px-0.5 text-[11px] font-medium uppercase tracking-wider text-white/45">
                          Kết quả hàng đầu
                        </p>
                        <div className="flex min-w-0 max-w-full gap-2.5 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-none">
                          {topResults.map((track) => (
                            <TopResultCard
                              key={track.id}
                              track={track}
                              isAdded={recentlyAddedIds.has(track.id)}
                              onAdd={handleAddSearchResult}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {listResults.length > 0 && (
                      <div className="min-w-0 space-y-2">
                        {showTopCards && (
                          <p className="px-0.5 text-[11px] font-medium uppercase tracking-wider text-white/45">
                            Tất cả kết quả
                          </p>
                        )}
                        {listResults.map((track) => {
                          const isAdded = recentlyAddedIds.has(track.id);
                          const thumbBroken = failedThumbIds.has(track.id);
                          const durText = formatDuration(track.durationSec);

                          return (
                            <div
                              key={track.id}
                              className="group flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-2 transition-colors hover:border-white/15 hover:bg-white/[0.06]"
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
                                aria-label={
                                  isAdded
                                    ? 'Đã thêm vào cuối hàng chờ'
                                    : `Thêm ${track.title} vào cuối hàng chờ`
                                }
                                className={cn(
                                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-all duration-200 cursor-pointer',
                                  isAdded
                                    ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300 pointer-events-none scale-105'
                                    : 'border-white/15 bg-white/[0.08] text-white hover:border-white hover:bg-white hover:text-zinc-950 active:scale-95',
                                )}
                              >
                                {isAdded ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </>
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
                      showAddedFeedback();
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
        <ScrollArea className="flex-1 p-3 space-y-3">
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
            <>
              {/* Active Now-Playing Track at Top */}
              {playingItem && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-0.5 text-[10.5px] font-medium text-white/50">
                    <span className="inline-flex items-center gap-1.5 text-white/85">
                      <span className="inline-flex h-2.5 items-end gap-[1.5px]" aria-hidden="true">
                        <span
                          style={{
                            backgroundColor: 'var(--vibe-accent, #ffffff)',
                            boxShadow: '0 0 6px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.6)',
                          }}
                          className="h-2 w-[1.5px] rounded-full transition-colors duration-700 animate-eq-bar"
                        />
                        <span
                          style={{
                            animationDelay: '0.18s',
                            backgroundColor: 'var(--vibe-accent, #ffffff)',
                            boxShadow: '0 0 6px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.6)',
                          }}
                          className="h-2.5 w-[1.5px] rounded-full transition-colors duration-700 animate-eq-bar"
                        />
                        <span
                          style={{
                            animationDelay: '0.35s',
                            backgroundColor: 'var(--vibe-accent, #ffffff)',
                            boxShadow: '0 0 6px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.6)',
                          }}
                          className="h-1.5 w-[1.5px] rounded-full transition-colors duration-700 animate-eq-bar"
                        />
                      </span>
                      Đang phát hiện tại
                    </span>

                    {waitingItems.length === 0 && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-white/40">
                        <Repeat className="h-2.5 w-2.5" />
                        Tự lặp lại bài này
                      </span>
                    )}
                  </div>

                  {(() => {
                    const thumbUrl = resolveQueueThumbUrl(
                      playingItem,
                      failedThumbIds.has(playingItem.id),
                    );
                    const formattedDur =
                      playingItem.durationSec !== 180
                        ? formatDuration(playingItem.durationSec)
                        : null;

                    return (
                      <div
                        style={{
                          borderColor: 'rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.28)',
                          background:
                            'linear-gradient(155deg, rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.1) 0%, rgba(255, 255, 255, 0.04) 52%, rgba(10, 12, 18, 0.34) 100%)',
                        }}
                        className="liquid-glass-card flex items-center gap-2.5 rounded-2xl p-2.5 transition-[border-color,box-shadow] duration-700"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/[0.06] ring-1 ring-white/15">
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt={playingItem.trackTitle}
                              onLoad={(e) => {
                                if (
                                  e.currentTarget.naturalWidth <= 120 &&
                                  thumbUrl.includes('/maxresdefault.jpg')
                                ) {
                                  markThumbFallback(playingItem.id);
                                }
                              }}
                              onError={() => markThumbFallback(playingItem.id)}
                              className={cn(
                                'h-full w-full object-cover',
                                isYouTubeHqFallbackUrl(thumbUrl) && 'scale-[1.35]',
                              )}
                            />
                          ) : (
                            <Music className="h-4 w-4 text-white" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="truncate text-xs font-semibold text-white">
                            {playingItem.trackTitle}
                          </p>
                          <div className="flex items-center gap-1.5 text-[10.5px] text-white/55">
                            <span className="truncate">
                              @{playingItem.user?.username ?? 'member'}
                            </span>
                            <span>·</span>
                            <span>{playingItem.sourceType}</span>
                            {formattedDur && (
                              <>
                                <span>·</span>
                                <span className="font-mono tabular-nums">{formattedDur}</span>
                              </>
                            )}
                          </div>
                        </div>

                        {isHost && (
                          <Tooltip side="left" content="Xóa bài này khỏi vòng xoay">
                            <button
                              type="button"
                              onClick={() => onRemoveTrack(playingItem.id)}
                              aria-label="Xóa bài đang phát"
                              className="rounded-md p-1.5 text-white/45 hover:bg-danger/15 hover:text-danger transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </Tooltip>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Upcoming Rotating FIFO Queue (Drag & Drop Sortable) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5 text-[10.5px] text-white/45">
                  <span className="font-medium text-white/65">
                    Tiếp theo ({waitingItems.length})
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-white/40">
                    {isHost && waitingItems.length >= 2 ? (
                      <>
                        <GripVertical className="h-2.5 w-2.5 text-white/50" />
                        <span>Kéo thả để đổi thứ tự</span>
                      </>
                    ) : (
                      <>
                        <Repeat className="h-2.5 w-2.5" />
                        <span>Tự xoay vòng · Phát xong xếp cuối</span>
                      </>
                    )}
                  </span>
                </div>

                {waitingItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/[0.08] bg-white/[0.015] px-3 py-4 text-center text-[11px] text-white/40">
                    Chưa có bài kế tiếp — bài đang phát sẽ tự xoay vòng phát lại khi kết thúc.
                  </div>
                ) : (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    modifiers={[restrictToVerticalAxis]}
                    onDragStart={handleDragStart}
                    onDragCancel={handleDragCancel}
                    onDragEnd={handleDragEnd}
                  >
                    <SortableContext
                      items={waitingItems.map((i) => i.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      <div className="space-y-2">
                        {waitingItems.map((item, waitingIdx) => {
                          const hasUpvoted = Boolean(
                            currentUserId && item.votes?.some((v) => v.userId === currentUserId),
                          );
                          const thumbUrl = resolveQueueThumbUrl(
                            item,
                            failedThumbIds.has(item.id),
                          );

                          return (
                            <SortableQueueRow
                              key={item.id}
                              item={item}
                              waitingIdx={waitingIdx}
                              canReorder={isHost}
                              hasUpvoted={hasUpvoted}
                              thumbUrl={thumbUrl}
                              onMarkThumbFallback={markThumbFallback}
                              onToggleUpvote={onToggleUpvote}
                              onRemoveTrack={onRemoveTrack}
                            />
                          );
                        })}
                      </div>
                    </SortableContext>

                    {/* Elevated Glass Drag Overlay */}
                    <DragOverlay
                      dropAnimation={{
                        duration: 180,
                        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                    >
                      {activeDragItem ? (
                        <div className="liquid-glass-popover flex items-center gap-2 rounded-xl p-2 scale-[1.02] cursor-grabbing select-none">
                          <span className="flex h-6 w-3.5 shrink-0 items-center justify-center text-white/80">
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>

                          <span className="w-5 shrink-0 text-center font-mono tabular-nums text-[11px] font-semibold text-white/85">
                            {String(Math.max(1, activeDragIndex + 1)).padStart(2, '0')}
                          </span>

                          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/[0.08] ring-1 ring-white/20">
                            {(() => {
                              const dragThumb = resolveQueueThumbUrl(
                                activeDragItem,
                                failedThumbIds.has(activeDragItem.id),
                              );
                              return dragThumb ? (
                                <img
                                  src={dragThumb}
                                  alt={activeDragItem.trackTitle}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <Music className="h-4 w-4 text-white/60" />
                              );
                            })()}
                          </div>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="truncate text-xs font-medium text-white">
                              {activeDragItem.trackTitle}
                            </p>
                            <p className="truncate text-[10.5px] text-white/55">
                              @{activeDragItem.user?.username ?? 'member'}
                            </p>
                          </div>

                          <span className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-white/[0.08] px-1.5 py-1 text-[11px] font-mono text-white/85">
                            <ArrowBigUp className="h-3.5 w-3.5" />
                            {activeDragItem.upvotesCount}
                          </span>
                        </div>
                      ) : null}
                    </DragOverlay>
                  </DndContext>
                )}
              </div>
            </>
          )}
        </ScrollArea>
      )}
    </div>
  );
}
