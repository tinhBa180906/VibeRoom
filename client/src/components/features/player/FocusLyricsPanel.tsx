import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Music2, RotateCcw, Search, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lyricsService } from '@/services/lyrics.service';
import { RealtimeQueueItem } from '@/stores/roomStore';

export interface FocusLyricsPanelProps {
  currentTrack: RealtimeQueueItem | null;
  currentTime: number;
  duration: number;
  canSeek: boolean;
  onSeek: (timeSec: number) => void;
}

const EDGE_FADE_MASK_STYLE: React.CSSProperties = {
  maskImage:
    'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 14%, black 26%, black 76%, rgba(0,0,0,0.85) 88%, transparent 100%)',
  WebkitMaskImage:
    'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 14%, black 26%, black 76%, rgba(0,0,0,0.85) 88%, transparent 100%)',
};

const USER_SCROLL_PAUSE_MS = 4500;

export function FocusLyricsPanel({
  currentTrack,
  currentTime,
  duration,
  canSeek,
  onSeek,
}: FocusLyricsPanelProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | HTMLParagraphElement | null>>([]);
  const userScrolledUntilRef = useRef<number>(0);

  // Track-scoped manual search state without synchronous setState in useEffect
  const trackIdentity = currentTrack ? `${currentTrack.id}::${currentTrack.trackUrl}` : 'idle';
  const [manualSearchState, setManualSearchState] = useState<{
    trackKey: string;
    submittedQuery: string;
    draft: string;
    searchOpen: boolean;
  }>({
    trackKey: trackIdentity,
    submittedQuery: '',
    draft: '',
    searchOpen: false,
  });

  const activeManualQuery =
    manualSearchState.trackKey === trackIdentity ? manualSearchState.submittedQuery : '';
  const draftInput =
    manualSearchState.trackKey === trackIdentity ? manualSearchState.draft : '';
  const isManualSearchOpen =
    manualSearchState.trackKey === trackIdentity ? manualSearchState.searchOpen : false;

  const durationHint =
    duration > 0 ? Math.round(duration / 10) * 10 : (currentTrack?.durationSec ?? 0);

  const { data: lyrics, isLoading, isFetching } = useQuery({
    queryKey: [
      'lyrics',
      currentTrack?.trackUrl ?? '',
      currentTrack?.trackTitle ?? '',
      activeManualQuery,
    ],
    queryFn: () =>
      lyricsService.getLyrics({
        title: currentTrack!.trackTitle,
        durationSec: durationHint > 0 ? durationHint : undefined,
        query: activeManualQuery || undefined,
      }),
    enabled: Boolean(currentTrack?.trackTitle),
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });

  const syncedLines = useMemo(
    () => (lyrics?.mode === 'synced' ? lyrics.lines : []),
    [lyrics],
  );
  const plainLines = useMemo(
    () => (lyrics?.mode === 'plain' ? lyrics.plainLines : []),
    [lyrics],
  );

  // Determine active synced line (last line with timeSec <= currentTime + 0.15)
  const activeIndex = useMemo(() => {
    if (syncedLines.length === 0) return -1;
    const adjustedTime = currentTime + 0.15;
    let idx = -1;
    for (let i = 0; i < syncedLines.length; i++) {
      if (syncedLines[i].timeSec <= adjustedTime) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [syncedLines, currentTime]);

  // Smoothly center active synced line around ~35% from top of container
  useEffect(() => {
    if (lyrics?.mode !== 'synced' || activeIndex < 0) return;
    if (Date.now() < userScrolledUntilRef.current) return;

    const container = scrollContainerRef.current;
    const activeEl = lineRefs.current[activeIndex];
    if (!container || !activeEl) return;

    const desiredTop =
      activeEl.offsetTop - container.clientHeight * 0.35 + activeEl.clientHeight * 0.5;
    container.scrollTo({
      top: Math.max(0, desiredTop),
      behavior: 'smooth',
    });
  }, [activeIndex, lyrics?.mode]);

  // Proportional auto-scroll when only plain lyrics exist
  useEffect(() => {
    if (lyrics?.mode !== 'plain' || plainLines.length === 0) return;
    if (duration <= 0 || Date.now() < userScrolledUntilRef.current) return;

    const container = scrollContainerRef.current;
    if (!container) return;
    const maxScroll = container.scrollHeight - container.clientHeight;
    if (maxScroll <= 0) return;

    const ratio = Math.min(1, Math.max(0, currentTime / duration));
    container.scrollTo({
      top: maxScroll * ratio,
      behavior: 'smooth',
    });
  }, [currentTime, duration, lyrics?.mode, plainLines.length]);

  const markManualScroll = () => {
    userScrolledUntilRef.current = Date.now() + USER_SCROLL_PAUSE_MS;
  };

  const handleManualSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftInput.trim();
    if (!trimmed) return;
    userScrolledUntilRef.current = 0;
    setManualSearchState({
      trackKey: trackIdentity,
      submittedQuery: trimmed,
      draft: trimmed,
      searchOpen: false,
    });
  };

  const handleResetAutoQuery = () => {
    userScrolledUntilRef.current = 0;
    setManualSearchState({
      trackKey: trackIdentity,
      submittedQuery: '',
      draft: '',
      searchOpen: false,
    });
  };

  if (!currentTrack) {
    return (
      <div className="flex h-[300px] lg:h-[min(64vh,520px)] flex-col items-start justify-center px-2 text-white/40">
        <Music2 className="mb-3 h-6 w-6 text-white/30" />
        <p className="text-base font-medium text-white/60">Phụ đề đồng bộ sẽ xuất hiện tại đây</p>
        <p className="mt-1 text-xs text-white/35">
          Thêm một bài hát vào phòng để thưởng thức lời nhạc trôi theo thời gian thực.
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex h-[320px] lg:h-[min(64vh,520px)] w-full flex-col bg-transparent select-none">
      {/* Subtle Top Meta & Quick Manual Re-search Trigger */}
      <div className="mb-1 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          {lyrics?.mode === 'synced' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium tracking-wide text-white/45">
              <Sparkles className="h-3 w-3 text-white/60" />
              Phụ đề đồng bộ
            </span>
          )}
          {lyrics?.mode === 'plain' && (
            <span className="text-[11px] font-medium tracking-wide text-white/40">
              Lời bài hát (tự cuộn)
            </span>
          )}
          {activeManualQuery && (
            <button
              type="button"
              onClick={handleResetAutoQuery}
              title="Quay lại kết quả tự động"
              className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-white/60 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Mặc định
            </button>
          )}
        </div>

        {lyrics?.mode !== 'none' && !isLoading && (
          <button
            type="button"
            onClick={() =>
              setManualSearchState((prev) => ({
                trackKey: trackIdentity,
                submittedQuery: prev.trackKey === trackIdentity ? prev.submittedQuery : '',
                draft: prev.trackKey === trackIdentity ? prev.draft : '',
                searchOpen: !(prev.trackKey === trackIdentity && prev.searchOpen),
              }))
            }
            title="Tìm lại lời bài hát thủ công"
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-white/40 hover:bg-white/[0.06] hover:text-white/80 transition-colors cursor-pointer"
          >
            <Search className="h-3 w-3" />
            <span className="hidden xl:inline">Đổi bản lời</span>
          </button>
        )}
      </div>

      {isManualSearchOpen && lyrics?.mode !== 'none' && (
        <form onSubmit={handleManualSearchSubmit} className="mb-2 flex items-center gap-1.5 px-1">
          <input
            type="text"
            value={draftInput}
            onChange={(e) =>
              setManualSearchState((prev) => ({
                trackKey: trackIdentity,
                submittedQuery: prev.trackKey === trackIdentity ? prev.submittedQuery : '',
                draft: e.target.value,
                searchOpen: true,
              }))
            }
            placeholder="Nhập tên bài & ca sĩ (VD: Akuma no Ko Ai Higuchi)..."
            aria-label="Tìm lại lời bài hát"
            className="h-8 flex-1 rounded-full border border-white/15 bg-black/35 px-3.5 text-xs text-white placeholder:text-white/40 backdrop-blur-md focus:border-white/35 focus:outline-none"
          />
          <button
            type="submit"
            className="h-8 rounded-full bg-white/90 px-3 text-xs font-medium text-zinc-950 hover:bg-white transition-colors cursor-pointer"
          >
            Tìm
          </button>
        </form>
      )}

      {/* Main Edge-Masked Lyrics Viewport */}
      {isLoading || isFetching ? (
        <div
          style={EDGE_FADE_MASK_STYLE}
          className="flex flex-1 flex-col justify-center gap-5 px-2"
        >
          <div className="h-5 w-3/5 rounded-full bg-white/10 animate-pulse" />
          <div className="h-7 w-4/5 rounded-full bg-white/20 animate-pulse" />
          <div className="h-5 w-2/3 rounded-full bg-white/12 animate-pulse" />
          <div className="h-5 w-3/4 rounded-full bg-white/10 animate-pulse" />
          <div className="h-5 w-1/2 rounded-full bg-white/[0.07] animate-pulse" />
        </div>
      ) : lyrics?.mode === 'synced' && syncedLines.length > 0 ? (
        <div
          ref={scrollContainerRef}
          onWheel={markManualScroll}
          onTouchMove={markManualScroll}
          style={EDGE_FADE_MASK_STYLE}
          className="scrollbar-none relative flex-1 overflow-y-auto px-1 pt-[26%] pb-[42%]"
        >
          <div className="flex flex-col items-start space-y-5">
            {syncedLines.map((line, idx) => {
              const isActive = idx === activeIndex;
              const isPast = activeIndex >= 0 && idx < activeIndex;
              const distance = activeIndex >= 0 ? Math.abs(idx - activeIndex) : idx;

              return (
                <button
                  key={`${line.timeSec}-${idx}`}
                  ref={(el) => {
                    lineRefs.current[idx] = el;
                  }}
                  type="button"
                  disabled={!canSeek}
                  onClick={() => {
                    if (!canSeek) return;
                    userScrolledUntilRef.current = 0;
                    onSeek(line.timeSec);
                  }}
                  className={cn(
                    'w-full text-left origin-left transition-all duration-500 ease-out focus:outline-none',
                    canSeek ? 'cursor-pointer hover:opacity-85' : 'cursor-default',
                    isActive &&
                      'text-white font-semibold text-xl md:text-2xl leading-relaxed opacity-100 scale-100 drop-shadow-[0_2px_14px_rgba(255,255,255,0.28)]',
                    isPast &&
                      distance <= 2 &&
                      'text-white/35 text-lg md:text-xl leading-relaxed opacity-35 blur-[0.5px] -translate-y-0.5',
                    isPast &&
                      distance > 2 &&
                      'text-white/25 text-lg md:text-xl leading-relaxed opacity-20 blur-[1px] -translate-y-1',
                    !isActive &&
                      !isPast &&
                      distance <= 3 &&
                      'text-white/45 text-lg md:text-xl leading-relaxed opacity-45',
                    !isActive &&
                      !isPast &&
                      distance > 3 &&
                      'text-white/30 text-lg md:text-xl leading-relaxed opacity-20 blur-[1px]',
                  )}
                >
                  {line.text}
                </button>
              );
            })}
          </div>
        </div>
      ) : lyrics?.mode === 'plain' && plainLines.length > 0 ? (
        <div
          ref={scrollContainerRef}
          onWheel={markManualScroll}
          onTouchMove={markManualScroll}
          style={EDGE_FADE_MASK_STYLE}
          className="scrollbar-none relative flex-1 overflow-y-auto px-1 pt-[18%] pb-[32%]"
        >
          <div className="space-y-4">
            {plainLines.map((line, idx) => (
              <p
                key={idx}
                className="text-lg md:text-xl leading-relaxed text-white/75 transition-opacity duration-300"
              >
                {line}
              </p>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-center space-y-4 px-2">
          <div className="space-y-1.5">
            <p className="text-base font-medium text-white/75">
              Chưa tìm thấy phụ đề đồng bộ cho bài này
            </p>
            <p className="text-xs text-white/45 leading-relaxed max-w-sm">
              Tiêu đề gốc có thể chứa ký tự phụ. Bạn có thể gõ gọn tên bài hát và nghệ sĩ để tìm
              lại ngay bên dưới:
            </p>
          </div>

          <form onSubmit={handleManualSearchSubmit} className="flex items-center gap-2 max-w-sm">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/40" />
              <input
                type="text"
                value={draftInput}
                onChange={(e) =>
                  setManualSearchState((prev) => ({
                    trackKey: trackIdentity,
                    submittedQuery: prev.trackKey === trackIdentity ? prev.submittedQuery : '',
                    draft: e.target.value,
                    searchOpen: false,
                  }))
                }
                placeholder="VD: Akuma no Ko Ai Higuchi"
                aria-label="Gõ tên bài hát để tìm lời"
                className="h-9 w-full rounded-full border border-white/15 bg-white/[0.05] pl-8 pr-3.5 text-xs text-white placeholder:text-white/35 backdrop-blur-md focus:border-white/35 focus:bg-white/[0.08] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="h-9 rounded-full bg-white px-4 text-xs font-medium text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer shrink-0"
            >
              Tìm lại
            </button>
          </form>

          {activeManualQuery && (
            <button
              type="button"
              onClick={handleResetAutoQuery}
              className="inline-flex w-fit items-center gap-1.5 text-xs text-white/45 hover:text-white/80 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Thử lại với tiêu đề gốc
            </button>
          )}
        </div>
      )}
    </div>
  );
}
