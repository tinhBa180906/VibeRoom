import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Headphones,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/layout';
import { CreateRoomModal } from '@/components/features/room/CreateRoomModal';
import { RoomCard } from '@/components/features/room/RoomCard';
import { Badge, Button, Input } from '@/components/ui';
import { cn } from '@/lib/utils';
import { getApiErrorMessage } from '@/services/api';
import { roomService } from '@/services/room.service';
import { useAuthStore } from '@/stores/authStore';
import { GENRE_FILTERS, RoomGenre } from '@/types/ui';

export function LobbyPage() {
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<'Tất cả' | RoomGenre>('Tất cả');
  const [createOpen, setCreateOpen] = useState(false);
  const [quickMatchLoading, setQuickMatchLoading] = useState(false);
  const [quickMatchError, setQuickMatchError] = useState<string | null>(null);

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

  const rooms = data?.rooms ?? [];

  const handleOpenCreate = () => {
    if (!isAuthenticated) {
      navigate('/auth');
      return;
    }
    setCreateOpen(true);
  };

  const handleQuickMatch = async () => {
    if (!isAuthenticated) {
      navigate('/auth');
      return;
    }
    setQuickMatchError(null);
    setQuickMatchLoading(true);
    try {
      const matched = await roomService.quickMatch();
      navigate(`/room/${matched.roomCode}`);
    } catch (err) {
      setQuickMatchError(getApiErrorMessage(err, 'Hiện chưa có phòng công khai nào khả dụng'));
    } finally {
      setQuickMatchLoading(false);
    }
  };

  return (
    <AppShell onOpenCreateRoom={handleOpenCreate}>
      <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Hero Banner */}
        <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-primary/15 via-white/[0.03] to-accent/10 backdrop-blur-2xl p-6 sm:p-9 shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2 max-w-xl">
              <Badge variant="primary" className="text-[11px]">
                <Sparkles className="h-3 w-3" />
                Midnight Lo-fi &amp; Social Chill Space
              </Badge>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-primary">
                Cùng bạn bè nghe nhạc đồng bộ theo từng nhịp thở
              </h1>
              <p className="text-sm text-text-secondary">
                Chọn một căn phòng yên tĩnh, bật chút tiếng mưa rơi, đồng bộ Pomodoro và thả mình vào
                không gian âm nhạc chung.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                variant="outline"
                size="lg"
                disabled={quickMatchLoading}
                onClick={handleQuickMatch}
              >
                {quickMatchLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-accent" />
                ) : (
                  <Shuffle className="h-4 w-4 text-accent" />
                )}
                Ghép phòng ngẫu nhiên
              </Button>
              <Button variant="primary" size="lg" onClick={handleOpenCreate}>
                <Plus className="h-4 w-4" />
                Tạo phòng mới
              </Button>
            </div>
          </div>

          {quickMatchError && (
            <div
              role="alert"
              className="mt-4 flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-accent-hover"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{quickMatchError}</span>
            </div>
          )}
        </section>

        {/* Search & Genre Filters */}
        <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm phòng theo tên hoặc mã phòng..."
              aria-label="Tìm kiếm phòng"
              className="pl-9"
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
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                    active
                      ? 'bg-primary text-primary-foreground border-primary shadow-glow-primary'
                      : 'bg-surface border-border text-text-muted hover:text-text-primary hover:bg-surface-elevated',
                  )}
                >
                  {genre}
                </button>
              );
            })}
          </div>
        </section>

        {/* Room Grid */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text-secondary flex items-center gap-2">
              <Headphones className="h-4 w-4 text-primary-hover" />
              Phòng công khai đang hoạt động
            </h2>
            <span className="font-mono text-xs text-text-muted">
              {data?.pagination.total ?? 0} phòng
            </span>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-52 rounded-lg border border-border bg-surface/70 animate-pulse p-4 flex flex-col justify-between"
                >
                  <div className="h-20 rounded-md bg-surface-elevated" />
                  <div className="space-y-2">
                    <div className="h-4 w-2/3 rounded bg-surface-elevated" />
                    <div className="h-3 w-1/2 rounded bg-surface-elevated" />
                  </div>
                </div>
              ))}
            </div>
          ) : isError ? (
            <div className="rounded-xl border border-danger/30 bg-danger/10 p-6 text-center space-y-3">
              <p className="text-sm font-medium text-danger">
                Không thể tải danh sách phòng: {getApiErrorMessage(error)}
              </p>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Thử lại
              </Button>
            </div>
          ) : rooms.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-strong bg-surface/50 p-10 text-center space-y-3">
              <p className="text-sm font-medium text-text-secondary">
                Chưa có phòng công khai nào phù hợp
              </p>
              <p className="text-xs text-text-muted">
                Hãy là người đầu tiên mở phòng nghe nhạc hoặc thử đổi bộ lọc thể loại.
              </p>
              <Button variant="primary" size="sm" onClick={handleOpenCreate}>
                <Plus className="h-3.5 w-3.5" />
                Tạo phòng mới
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {rooms.map((room) => (
                <RoomCard key={room.id} room={room} />
              ))}
            </div>
          )}
        </section>
      </div>

      <CreateRoomModal open={createOpen} onOpenChange={setCreateOpen} />
    </AppShell>
  );
}

export default LobbyPage;
