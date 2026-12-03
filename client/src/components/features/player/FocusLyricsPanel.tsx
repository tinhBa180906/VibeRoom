import { useEffect, useRef, useState } from 'react';
import { Check, Minus, Music2, Plus, RotateCcw, Search, Sparkles } from 'lucide-react';
import { Tooltip } from '@/components/ui';
import { buildTrackLyricsKey, useSyncedLyrics } from '@/hooks/useSyncedLyrics';
import { cn } from '@/lib/utils';
import { RealtimeQueueItem } from '@/stores/roomStore';

export interface FocusLyricsPanelProps {
  currentTrack: RealtimeQueueItem | null;
  currentTime: number;
  duration: number;
  canSeek: boolean;
  compact?: boolean;
  cinemaMode?: boolean;
  pickerOpen?: boolean;
  onPickerOpenChange?: (open: boolean) => void;
  onSeek: (timeSec: number) => void;
}

const EDGE_FADE_MASK_STYLE: React.CSSProperties = {
  maskImage:
    'linear-gradient(to bottom, transparent 0%, black 14%, black 84%, transparent 100%)',
  WebkitMaskImage:
    'linear-gradient(to bottom, transparent 0%, black 14%, black 84%, transparent 100%)',
};

const USER_SCROLL_PAUSE_MS = 4500;

function formatCandidateDuration(sec: number | null): string | null {
  if (!sec || sec <= 0) return null;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function FocusLyricsPanel({
  currentTrack,
  currentTime,
  duration,
  canSeek,
  compact = false,
  cinemaMode = false,
  pickerOpen,
  onPickerOpenChange,
  onSeek,
}: FocusLyricsPanelProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | HTMLParagraphElement | null>>([]);
  const userScrolledUntilRef = useRef<number>(0);

  const trackIdentity = buildTrackLyricsKey(currentTrack);
  const {
    lyrics,
    candidates,
    selectedCandidateId,
    selectCandidateForTrack,
    isLoading,
    isFetching,
    syncedLines,
    plainLines,
    activeIndex,
    activeManualQuery,
    setManualQueryForTrack,
    offsetSec,
    adjustOffsetBy,
    resetOffset,
  } = useSyncedLyrics(currentTrack, currentTime, duration);

  const [uiSearchState, setUiSearchState] = useState<{
    trackKey: string;
    draft: string;
    searchOpen: boolean;
  }>({
    trackKey: trackIdentity,
    draft: '',
    searchOpen: false,
  });

  const draftInput = uiSearchState.trackKey === trackIdentity ? uiSearchState.draft : '';
  const localSearchOpen =
    uiSearchState.trackKey === trackIdentity ? uiSearchState.searchOpen : false;
  const isManualSearchOpen = pickerOpen !== undefined ? pickerOpen : localSearchOpen;

  const setPickerVisibility = (nextOpen: boolean) => {
    setUiSearchState((prev) => ({
      trackKey: trackIdentity,
      draft: prev.trackKey === trackIdentity ? prev.draft : '',
      searchOpen: nextOpen,
    }));
    onPickerOpenChange?.(nextOpen);
  };

  // Smoothly position active synced line around ~40% (38%–42% sweet spot) from top
  useEffect(() => {
    if (lyrics?.mode !== 'synced' || activeIndex < 0) return;
    if (Date.now() < userScrolledUntilRef.current) return;

    const container = scrollContainerRef.current;
    const activeEl = lineRefs.current[activeIndex];
    if (!container || !activeEl) return;

    const desiredTop =
      activeEl.offsetTop - container.clientHeight * 0.4 + activeEl.clientHeight * 0.5;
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

    const ratio = Math.min(1, Math.max(0, (currentTime + offsetSec) / duration));
    container.scrollTo({
      top: maxScroll * ratio,
      behavior: 'smooth',
    });
  }, [currentTime, offsetSec, duration, lyrics?.mode, plainLines.length]);

  const markManualScroll = () => {
    userScrolledUntilRef.current = Date.now() + USER_SCROLL_PAUSE_MS;
  };

  const handleManualSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftInput.trim();
    if (!trimmed) return;
    userScrolledUntilRef.current = 0;
    setManualQueryForTrack(trimmed);
    setUiSearchState({
      trackKey: trackIdentity,
      draft: trimmed,
      searchOpen: false,
    });
    onPickerOpenChange?.(false);
  };

  const handleResetAutoQuery = () => {
    userScrolledUntilRef.current = 0;
    setManualQueryForTrack('');
    selectCandidateForTrack(null);
    setUiSearchState({
      trackKey: trackIdentity,
      draft: '',
      searchOpen: false,
    });
    onPickerOpenChange?.(false);
  };

  if (!currentTrack) {
    return (
      <div
        className={cn(
          'flex flex-col items-start justify-center px-2 text-white/40',
          compact ? 'h-full w-full items-center text-center' : 'h-[300px] lg:h-[min(64vh,520px)]',
        )}
      >
        <Music2 className="mb-3 h-6 w-6 text-white/30" />
        <p className="text-sm sm:text-base font-medium text-white/60">
          Phụ đề đồng bộ sẽ xuất hiện tại đây
        </p>
        <p className="mt-1 text-xs text-white/35">
          Thêm một bài hát vào phòng để thưởng thức lời nhạc trôi theo thời gian thực.
        </p>
      </div>
    );
  }

  const activeCandidateId = selectedCandidateId ?? candidates[0]?.id ?? null;
  const formattedOffset = `${offsetSec > 0 ? '+' : ''}${offsetSec.toFixed(1)}s`;

  return (
    <div
      className={cn(
        'group/lyrics-panel relative flex w-full flex-col bg-transparent select-none',
        compact ? 'h-full min-h-0' : 'h-[320px] lg:h-[min(64vh,520px)]',
      )}
    >
      {/* Subtle Top Meta, Sync Offset Controls & Version Switcher */}
      <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          {lyrics?.mode === 'synced' && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-white/50 truncate">
              <Sparkles
                style={{ color: 'var(--vibe-accent, #ffffff)' }}
                className="h-3 w-3 shrink-0 transition-colors duration-700"
              />
              <span className="truncate">
                {lyrics.artistName ? `${lyrics.trackName ?? 'Phụ đề'} · ${lyrics.artistName}` : 'Phụ đề đồng bộ'}
              </span>
            </span>
          )}
          {lyrics?.mode === 'plain' && (
            <span className="truncate text-[11px] font-medium tracking-wide text-white/40">
              {lyrics.artistName
                ? `Lời bài hát · ${lyrics.artistName}`
                : 'Lời bài hát (tự cuộn)'}
            </span>
          )}
          {(activeManualQuery || selectedCandidateId !== null) && (
            <button
              type="button"
              onClick={handleResetAutoQuery}
              title="Quay lại kết quả tự động"
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-white/60 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Mặc định
            </button>
          )}
        </div>

        {/* Right Controls: Sync Offset (-0.5s / ±X.Xs / +0.5s) + Version Switcher */}
        {lyrics?.mode !== 'none' && !isLoading && (
          <div className="flex items-center gap-1.5 shrink-0">
            {lyrics?.mode === 'synced' && (
              <div
                className={cn(
                  'inline-flex items-center gap-0.5 rounded-full border px-1 py-0.5 backdrop-blur-md transition-all duration-200',
                  offsetSec !== 0 || compact
                    ? 'opacity-100 border-white/20 bg-white/[0.08]'
                    : 'opacity-0 group-hover/lyrics-panel:opacity-100 focus-within:opacity-100 border-white/[0.08] bg-white/[0.035]',
                )}
              >
                <Tooltip side="bottom" content="Lùi phụ đề -0.5s (chữ hiện trễ hơn)">
                  <button
                    type="button"
                    disabled={offsetSec <= -15}
                    onClick={() => adjustOffsetBy(-0.5)}
                    aria-label="Giảm bù nhịp phụ đề 0.5 giây"
                    className="flex h-5 w-5 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-30 transition-colors cursor-pointer"
                  >
                    <Minus className="h-2.5 w-2.5" />
                  </button>
                </Tooltip>

                <Tooltip
                  side="bottom"
                  content={
                    offsetSec !== 0
                      ? 'Nhấn để đặt lại độ trễ về 0.0s'
                      : 'Bù lệch nhịp phụ đề (dành cho MV có intro)'
                  }
                >
                  <button
                    type="button"
                    onClick={resetOffset}
                    aria-label="Đặt lại bù nhịp phụ đề về 0 giây"
                    style={
                      offsetSec !== 0
                        ? { color: 'var(--vibe-accent, #ffffff)' }
                        : undefined
                    }
                    className={cn(
                      'min-w-[38px] px-1 text-center font-mono tabular-nums text-[10px] font-medium transition-colors cursor-pointer',
                      offsetSec === 0 && 'text-white/45 hover:text-white/80',
                    )}
                  >
                    {formattedOffset}
                  </button>
                </Tooltip>

                <Tooltip side="bottom" content="Đẩy phụ đề sớm +0.5s (bù MV có intro)">
                  <button
                    type="button"
                    disabled={offsetSec >= 15}
                    onClick={() => adjustOffsetBy(0.5)}
                    aria-label="Tăng bù nhịp phụ đề 0.5 giây"
                    className="flex h-5 w-5 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-30 transition-colors cursor-pointer"
                  >
                    <Plus className="h-2.5 w-2.5" />
                  </button>
                </Tooltip>
              </div>
            )}

            <button
              type="button"
              onClick={() => setPickerVisibility(!isManualSearchOpen)}
              title="Đổi bản lời hoặc tìm kiếm thủ công"
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] transition-colors cursor-pointer',
                isManualSearchOpen
                  ? 'liquid-glass-pill text-white'
                  : 'text-white/45 hover:bg-white/[0.06] hover:text-white/85',
              )}
            >
              <Search className="h-3 w-3" />
              <span className="hidden xl:inline">Đổi bản lời</span>
            </button>
          </div>
        )}
      </div>

      {/* Candidate Picker & Manual Search Drawer (Apple Liquid Glass Popover) */}
      {isManualSearchOpen && lyrics?.mode !== 'none' && (
        <div className="liquid-glass-popover mb-2.5 space-y-2 rounded-2xl p-2.5">
          {candidates.length > 1 && (
            <div className="space-y-1">
              <p className="px-1 text-[10px] font-medium uppercase tracking-wider text-white/40">
                Các bản lời khả dụng ({candidates.length})
              </p>
              <div className="max-h-28 overflow-y-auto space-y-1 pr-0.5 scrollbar-none">
                {candidates.map((cand) => {
                  const isPicked = cand.id === activeCandidateId;
                  const durLabel = formatCandidateDuration(cand.durationSec);
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => {
                        userScrolledUntilRef.current = 0;
                        selectCandidateForTrack(cand.id);
                        setPickerVisibility(false);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[11px] transition-colors cursor-pointer',
                        isPicked
                          ? 'bg-white/[0.12] text-white'
                          : 'text-white/65 hover:bg-white/[0.06] hover:text-white',
                      )}
                    >
                      <span className="truncate">
                        <span className="font-medium">{cand.trackName}</span>
                        <span className="text-white/45"> · {cand.artistName}</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5 font-mono tabular-nums text-[10px] text-white/45">
                        {cand.mode === 'synced' ? 'LRC' : 'Text'}
                        {durLabel ? ` · ${durLabel}` : ''}
                        {isPicked && <Check className="h-3 w-3 text-white" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <form onSubmit={handleManualSearchSubmit} className="flex items-center gap-1.5">
            <input
              type="text"
              value={draftInput}
              onChange={(e) =>
                setUiSearchState({
                  trackKey: trackIdentity,
                  draft: e.target.value,
                  searchOpen: true,
                })
              }
              placeholder="Tìm tên bài & ca sĩ (VD: Yếu Đuối Hoàng Dũng)..."
              aria-label="Tìm lại lời bài hát"
              className="h-9 sm:h-8 flex-1 rounded-full border border-white/15 bg-white/[0.05] px-3.5 text-base sm:text-xs text-white placeholder:text-white/40 focus:border-white/35 focus:outline-none"
            />
            <button
              type="submit"
              className="h-8 rounded-full bg-white px-3 text-xs font-medium text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer shrink-0"
            >
              Tìm
            </button>
          </form>
        </div>
      )}

      {/* Main Edge-Masked Depth-of-Field Lyrics Viewport */}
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
          className="group/lyrics scrollbar-none relative flex-1 overflow-y-auto px-1 pt-[28%] pb-[44%]"
        >
          <div className="flex flex-col items-start space-y-5">
            {syncedLines.map((line, idx) => {
              const isActive = idx === activeIndex;
              const distance = activeIndex >= 0 ? Math.abs(idx - activeIndex) : idx + 1;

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
                    onSeek(Math.max(0, line.timeSec - offsetSec));
                  }}
                  style={
                    isActive
                      ? {
                          textShadow: cinemaMode
                            ? '0 2px 18px rgba(0, 0, 0, 0.88), 0 0 26px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.42)'
                            : '0 0 24px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.36), 0 2px 12px rgba(0, 0, 0, 0.35)',
                        }
                      : cinemaMode
                        ? { textShadow: '0 1px 10px rgba(0, 0, 0, 0.78)' }
                        : undefined
                  }
                  className={cn(
                    'w-full text-left origin-left transition-[opacity,filter,transform,color,text-shadow] duration-[280ms] ease-out focus:outline-none',
                    canSeek ? 'cursor-pointer hover:!opacity-95' : 'cursor-default',
                    isActive &&
                      (compact
                        ? 'text-white font-semibold text-lg sm:text-xl leading-relaxed opacity-100 scale-100 blur-0'
                        : 'text-white font-semibold text-xl md:text-2xl leading-relaxed opacity-100 scale-100 blur-0'),
                    !isActive &&
                      distance === 1 &&
                      (compact
                        ? 'text-white/90 text-base sm:text-lg leading-relaxed opacity-[0.58] blur-[0.4px] group-hover/lyrics:opacity-80 group-hover/lyrics:blur-0'
                        : 'text-white/90 text-lg md:text-xl leading-relaxed opacity-[0.55] blur-[0.4px] group-hover/lyrics:opacity-80 group-hover/lyrics:blur-0'),
                    !isActive &&
                      distance === 2 &&
                      (compact
                        ? 'text-white/85 text-base sm:text-lg leading-relaxed opacity-[0.34] blur-[1px] group-hover/lyrics:opacity-70 group-hover/lyrics:blur-0'
                        : 'text-white/85 text-lg md:text-xl leading-relaxed opacity-[0.32] blur-[1px] group-hover/lyrics:opacity-70 group-hover/lyrics:blur-0'),
                    !isActive &&
                      distance >= 3 &&
                      (compact
                        ? 'text-white/80 text-base sm:text-lg leading-relaxed opacity-[0.2] blur-[1.5px] group-hover/lyrics:opacity-55 group-hover/lyrics:blur-0'
                        : 'text-white/80 text-lg md:text-xl leading-relaxed opacity-[0.18] blur-[1.6px] group-hover/lyrics:opacity-55 group-hover/lyrics:blur-0'),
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
                style={
                  cinemaMode ? { textShadow: '0 1px 10px rgba(0, 0, 0, 0.78)' } : undefined
                }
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
              Chưa tìm thấy phụ đề khớp với bài hát này
            </p>
            <p className="text-xs text-white/45 leading-relaxed max-w-sm">
              Hệ thống đã lọc bỏ các bản lời không khớp ca sĩ/thời lượng. Bạn có thể gõ gọn tên bài
              hát và nghệ sĩ để tìm chính xác hơn:
            </p>
          </div>

          <form onSubmit={handleManualSearchSubmit} className="flex items-center gap-2 max-w-sm">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/40" />
              <input
                type="text"
                value={draftInput}
                onChange={(e) =>
                  setUiSearchState({
                    trackKey: trackIdentity,
                    draft: e.target.value,
                    searchOpen: false,
                  })
                }
                placeholder="VD: Yếu Đuối Hoàng Dũng"
                aria-label="Gõ tên bài hát để tìm lời"
                className="h-10 sm:h-9 w-full rounded-full border border-white/15 bg-white/[0.05] pl-8 pr-3.5 text-base sm:text-xs text-white placeholder:text-white/35 backdrop-blur-md focus:border-white/35 focus:bg-white/[0.08] focus:outline-none"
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
