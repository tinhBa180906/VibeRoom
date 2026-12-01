import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Disc3,
  Hash,
  Headphones,
  Loader2,
  Music2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/layout';
import { CreateRoomModal } from '@/components/features/room/CreateRoomModal';
import { RoomCard } from '@/components/features/room/RoomCard';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { getApiErrorMessage } from '@/services/api';
import { presetService, PresetTrackDto } from '@/services/preset.service';
import {
  getGenreGradientStyle,
  resolveTrackArtworkUrl,
  roomService,
} from '@/services/room.service';
import { useAuthStore } from '@/stores/authStore';
import { GENRE_FILTERS, RoomGenre } from '@/types/ui';

function buildPresetRoomTitle(genreTag: string, username?: string): string {
  const cleanUser = (username ?? 'bạn').trim();
  const candidate = `Phòng ${genreTag} của ${cleanUser}`;
  return candidate.length <= 50 ? candidate : candidate.slice(0, 50).trim();
}

interface PresetQuickCardProps {
  preset: PresetTrackDto;
  isStarting: boolean;
  disabled: boolean;
  onSelect: (preset: PresetTrackDto) => void;
}

function PresetQuickCard({ preset, isStarting, disabled, onSelect }: PresetQuickCardProps) {
  const rawThumb = resolveTrackArtworkUrl(preset.thumbnailUrl, preset.trackUrl);
  const [fallbackOverride, setFallbackOverride] = useState<{
    raw: string;
    resolved: string | null;
  } | null>(null);

  const displayThumb =
    rawThumb && fallbackOverride?.raw === rawThumb ? fallbackOverride.resolved : rawThumb;

  const handleThumbError = () => {
    if (!rawThumb || !displayThumb) return;
    if (displayThumb.includes('/maxresdefault.jpg')) {
      setFallbackOverride({
        raw: rawThumb,
        resolved: displayThumb.replace('/maxresdefault.jpg', '/hqdefault.jpg'),
      });
    } else {
      setFallbackOverride({ raw: rawThumb, resolved: null });
    }
  };

  const handleThumbLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (!rawThumb || !displayThumb) return;
    if (
      displayThumb.includes('/maxresdefault.jpg') &&
      e.currentTarget.naturalWidth > 0 &&
      e.currentTarget.naturalWidth <= 120
    ) {
      setFallbackOverride({
        raw: rawThumb,
        resolved: displayThumb.replace('/maxresdefault.jpg', '/hqdefault.jpg'),
      });
    }
  };

  const genreStyle = getGenreGradientStyle(preset.genreTag);

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSelect(preset)}
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025] text-left backdrop-blur-xl transition-all duration-300 cursor-pointer',
        'hover:border-white/20 hover:bg-white/[0.05] hover:-translate-y-0.5 hover:shadow-[0_14px_36px_rgba(0,0,0,0.45)]',
        'disabled:opacity-60 disabled:pointer-events-none',
      )}
    >
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0a0c14]">
        {displayThumb ? (
          <>
            <img
              src={displayThumb}
              alt={preset.title}
              loading="lazy"
              onError={handleThumbError}
              onLoad={handleThumbLoad}
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090b12] via-black/25 to-black/15" />
          </>
        ) : (
          <div
            className={cn(
              'absolute inset-0 bg-gradient-to-br transition-transform duration-500 ease-out group-hover:scale-105',
              genreStyle.gradient,
            )}
          >
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-20">
              <Disc3 className="h-12 w-12 text-white" />
            </div>
          </div>
        )}

        <div className="relative z-10 flex h-full flex-col justify-between p-3">
          <div className="flex items-center justify-between gap-1.5">
            <span className="rounded-full border border-white/10 bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-md">
              {preset.genreTag}
            </span>
            <span className="rounded-full border border-white/10 bg-black/45 px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-300 backdrop-blur-md">
              {preset.sourceType === 'SOUNDCLOUD' ? 'SoundCloud' : 'YouTube'}
            </span>
          </div>

          <div className="flex justify-end">
            <span
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-md transition-all duration-200',
                'group-hover:scale-105 group-hover:bg-white group-hover:text-zinc-950 group-hover:border-white',
              )}
            >
              {isStarting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
              )}
            </span>
          </div>
        </div>
      </div>

      <div className="p-3.5 space-y-1">
        <p className="truncate text-sm font-medium text-zinc-100 group-hover:text-white">
          {preset.title}
        </p>
        <p className="text-[11px] text-zinc-500">
          {isStarting ? 'Đang khởi tạo phòng nghe...' : 'Chạm để mở phòng & phát ngay'}
        </p>
      </div>
    </button>
  );
}

export function LobbyPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAuthenticated, user } = useAuthStore();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<'Tất cả' | RoomGenre>('Tất cả');
  const [createOpen, setCreateOpen] = useState(false);

  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [quickJoinError, setQuickJoinError] = useState<string | null>(null);

  const [quickMatchLoading, setQuickMatchLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [startingPresetId, setStartingPresetId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['rooms', debouncedSearch, selectedGenre],
    queryFn: () =>
      roomService.listRooms({
        search: debouncedSearch || undefined,
        genre: selectedGenre === 'Tất cả' ? undefined : selectedGenre,
      }),
  });

  const { data: presets = [], isLoading: presetsLoading } = useQuery({
    queryKey: ['presets', 'lobby'],
    queryFn: () => presetService.listPresets(),
    staleTime: 60_000,
  });

  const rooms = data?.rooms ?? [];
  const filteredPresets =
    selectedGenre === 'Tất cả'
      ? presets
      : presets.filter((item) => item.genreTag === selectedGenre);
  const visiblePresets = filteredPresets.length > 0 ? filteredPresets : presets;

  const handleOpenCreate = () => {
    if (!isAuthenticated) {
      navigate('/auth');
      return;
    }
    setCreateOpen(true);
  };

  const handleQuickJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = roomCodeInput.replace(/^#+/, '').trim().toUpperCase();
    if (cleaned.length < 4 || cleaned.length > 12) {
      setQuickJoinError('Vui lòng nhập mã phòng hợp lệ (ví dụ: ABKZ03EH)');
      return;
    }
    setQuickJoinError(null);
    if (!isAuthenticated) {
      navigate('/auth');
      return;
    }
    navigate(`/room/${encodeURIComponent(cleaned)}`);
  };

  const handleQuickMatch = async () => {
    if (!isAuthenticated) {
      navigate('/auth');
      return;
    }
    setActionError(null);
    setQuickMatchLoading(true);
    try {
      const matched = await roomService.quickMatch();
      navigate(`/room/${matched.roomCode}`);
    } catch (err) {
      setActionError(getApiErrorMessage(err, 'Hiện chưa có phòng công khai nào khả dụng'));
    } finally {
      setQuickMatchLoading(false);
    }
  };

  const handleQuickStartPreset = async (preset: PresetTrackDto) => {
    if (!isAuthenticated) {
      navigate('/auth');
      return;
    }
    if (startingPresetId) return;

    setActionError(null);
    setStartingPresetId(preset.id);
    try {
      const genreStyle = getGenreGradientStyle(preset.genreTag);
      const created = await roomService.createRoom({
        title: buildPresetRoomTitle(preset.genreTag, user?.username),
        genreTag: preset.genreTag,
        themeId: genreStyle.themeId,
        isPrivate: false,
        presetTrackId: preset.id,
      });
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
      navigate(`/room/${created.roomCode}`);
    } catch (err) {
      setActionError(getApiErrorMessage(err, 'Không thể khởi tạo phòng từ bài nhạc mẫu'));
      setStartingPresetId(null);
    }
  };

  return (
    <AppShell onOpenCreateRoom={handleOpenCreate}>
      <div className="relative min-h-full overflow-x-hidden">
        {/* Subtle Ambient Glow Backdrop connecting LobbyPage with RoomPage */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[420px] overflow-hidden"
        >
          <div className="absolute -left-24 -top-28 h-80 w-[480px] rounded-full bg-indigo-500/[0.13] blur-[120px]" />
          <div className="absolute right-0 -top-20 h-72 w-96 rounded-full bg-cyan-500/[0.08] blur-[130px]" />
        </div>

        <div className="relative z-10 mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 space-y-8">
          {/* Open Ambient Hero Section */}
          <section className="pt-1 pb-2 space-y-4">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-3 max-w-xl">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.09] bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-zinc-300 backdrop-blur-md">
                  <Sparkles className="h-3 w-3 text-indigo-300" />
                  Midnight Lo-fi &amp; Ambient Space
                </span>
                <h1 className="text-2xl sm:text-3xl lg:text-[32px] font-semibold tracking-tight text-zinc-50 leading-tight">
                  Cùng bạn bè nghe nhạc đồng bộ theo từng nhịp thở
                </h1>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Chọn một căn phòng đang phát nhạc, hòa chút tiếng mưa rơi cùng đồng hồ Pomodoro
                  chung hoặc khởi tạo phòng mới chỉ với một chạm.
                </p>
              </div>

              {/* Right-side Quick Actions */}
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <form
                  onSubmit={handleQuickJoinSubmit}
                  className="flex items-center rounded-xl border border-white/[0.09] bg-white/[0.04] focus-within:border-white/25 focus-within:bg-white/[0.07] transition-all h-10 pl-3 pr-1"
                >
                  <Hash className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                  <input
                    type="text"
                    value={roomCodeInput}
                    onChange={(e) => {
                      setRoomCodeInput(e.target.value);
                      if (quickJoinError) setQuickJoinError(null);
                    }}
                    maxLength={12}
                    placeholder="Mã phòng (VD: ABKZ03EH)"
                    aria-label="Nhập mã phòng để vào nhanh"
                    className="w-36 sm:w-40 bg-transparent px-2 font-mono text-xs uppercase text-zinc-100 placeholder:font-sans placeholder:normal-case placeholder:text-zinc-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    title="Vào phòng bằng mã"
                    aria-label="Vào phòng bằng mã"
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.07] text-zinc-300 hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </form>

                <button
                  type="button"
                  disabled={quickMatchLoading}
                  onClick={handleQuickMatch}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.1] bg-white/[0.06] px-4 text-xs sm:text-sm font-medium text-zinc-100 transition-all hover:bg-white/[0.11] disabled:opacity-50 cursor-pointer"
                >
                  {quickMatchLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-zinc-300" />
                  ) : (
                    <Shuffle className="h-4 w-4 text-zinc-300" />
                  )}
                  Ghép ngẫu nhiên
                </button>

                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-white px-4 text-xs sm:text-sm font-medium text-zinc-950 shadow-sm transition-colors hover:bg-zinc-200 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Tạo phòng mới
                </button>
              </div>
            </div>

            {(quickJoinError || actionError) && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5 text-xs text-zinc-200 backdrop-blur-md"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-300" />
                <span>{quickJoinError ?? actionError}</span>
              </div>
            )}
          </section>

          {/* Dark Glass Search & Monochrome Genre Filter Bar */}
          <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-y border-white/[0.06] py-3.5">
            <div className="relative w-full sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm phòng theo tên hoặc mã phòng..."
                aria-label="Tìm kiếm phòng"
                className="h-10 w-full rounded-xl border border-white/[0.08] bg-white/[0.04] pl-9 pr-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 transition-all hover:bg-white/[0.06] focus:border-white/25 focus:bg-white/[0.07] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {GENRE_FILTERS.map((genre) => {
                const active = selectedGenre === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => setSelectedGenre(genre)}
                    className={cn(
                      'rounded-full border px-3.5 py-1.5 text-xs transition-all cursor-pointer',
                      active
                        ? 'border-white bg-white font-medium text-zinc-950 shadow-sm'
                        : 'border-white/[0.07] bg-white/[0.04] font-medium text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100',
                    )}
                  >
                    {genre}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Active Public Rooms Grid */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
                <Headphones className="h-4 w-4 text-zinc-400" />
                Phòng công khai đang hoạt động
              </h2>
              <span className="font-mono text-xs text-zinc-500">
                {data?.pagination.total ?? 0} phòng
              </span>
            </div>

            {isLoading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.02] animate-pulse"
                  >
                    <div className="aspect-[16/9] w-full bg-white/[0.05]" />
                    <div className="p-4 space-y-2.5">
                      <div className="h-4 w-2/3 rounded bg-white/[0.06]" />
                      <div className="h-3 w-1/2 rounded bg-white/[0.04]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : isError ? (
              <div className="rounded-2xl border border-danger/30 bg-danger/10 p-6 text-center space-y-3">
                <p className="text-sm font-medium text-danger">
                  Không thể tải danh sách phòng: {getApiErrorMessage(error)}
                </p>
                <Button variant="outline" size="sm" onClick={() => void refetch()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Thử lại
                </Button>
              </div>
            ) : rooms.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/[0.1] bg-white/[0.02] p-10 text-center space-y-3">
                <p className="text-sm font-medium text-zinc-200">
                  Chưa có phòng công khai nào phù hợp
                </p>
                <p className="text-xs text-zinc-500">
                  Hãy mở một không gian nghe nhạc mới hoặc chọn một bài bên dưới để khởi động ngay.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-medium text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tạo phòng mới
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {rooms.map((room) => (
                  <RoomCard key={room.id} room={room} />
                ))}
              </div>
            )}
          </section>

          {/* Quick-Start from Preset Tracks Section */}
          {(presetsLoading || visiblePresets.length > 0) && (
            <section className="space-y-4 pt-2">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
                    <Music2 className="h-4 w-4 text-zinc-400" />
                    Bắt đầu nhanh từ Kho nhạc mẫu
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Chọn một giai điệu yêu thích để tự động mở phòng công khai và phát nhạc ngay lập tức.
                  </p>
                </div>
                {selectedGenre !== 'Tất cả' && filteredPresets.length > 0 && (
                  <span className="font-mono text-[11px] text-zinc-500">
                    Gợi ý theo {selectedGenre}
                  </span>
                )}
              </div>

              {presetsLoading ? (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.02] animate-pulse"
                    >
                      <div className="aspect-[16/9] w-full bg-white/[0.05]" />
                      <div className="p-3.5 space-y-2">
                        <div className="h-3.5 w-3/4 rounded bg-white/[0.06]" />
                        <div className="h-2.5 w-1/2 rounded bg-white/[0.04]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {visiblePresets.slice(0, 8).map((preset) => (
                    <PresetQuickCard
                      key={preset.id}
                      preset={preset}
                      isStarting={startingPresetId === preset.id}
                      disabled={startingPresetId !== null}
                      onSelect={(item) => void handleQuickStartPreset(item)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      <CreateRoomModal open={createOpen} onOpenChange={setCreateOpen} />
    </AppShell>
  );
}

export default LobbyPage;
