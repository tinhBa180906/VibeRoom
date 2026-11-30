import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Headphones, Plus, Search, Shuffle, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/layout';
import { CreateRoomModal } from '@/components/features/room/CreateRoomModal';
import { RoomCard } from '@/components/features/room/RoomCard';
import { Badge, Button, Input } from '@/components/ui';
import { cn } from '@/lib/utils';
import { RoomGenre } from '@/types/ui';
import { GENRE_FILTERS, MOCK_ROOMS } from '@/utils/mockData';

export function LobbyPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<'Tất cả' | RoomGenre>('Tất cả');
  const [createOpen, setCreateOpen] = useState(false);

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MOCK_ROOMS.filter((room) => {
      const matchesGenre = selectedGenre === 'Tất cả' || room.genreTag === selectedGenre;
      const matchesQuery =
        !q ||
        room.title.toLowerCase().includes(q) ||
        room.roomCode.toLowerCase().includes(q) ||
        room.hostName.toLowerCase().includes(q);
      return matchesGenre && matchesQuery;
    });
  }, [search, selectedGenre]);

  const handleQuickMatch = () => {
    const publicRooms = MOCK_ROOMS.filter((r) => !r.isPrivate);
    const pick = publicRooms[Math.floor(Math.random() * publicRooms.length)] ?? MOCK_ROOMS[0];
    if (pick) navigate(`/room/${pick.roomCode}`);
  };

  return (
    <AppShell onOpenCreateRoom={() => setCreateOpen(true)}>
      <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Hero Banner */}
        <section className="relative overflow-hidden rounded-2xl border border-border-strong bg-gradient-to-br from-primary/20 via-surface to-accent/10 p-6 sm:p-8 shadow-glass">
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
              <Button variant="outline" size="lg" onClick={handleQuickMatch}>
                <Shuffle className="h-4 w-4 text-accent" />
                Ghép phòng ngẫu nhiên
              </Button>
              <Button variant="primary" size="lg" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Tạo phòng mới
              </Button>
            </div>
          </div>
        </section>

        {/* Search & Genre Filters */}
        <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm phòng theo tên, mã phòng hoặc Host..."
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
              Phòng đang hoạt động
            </h2>
            <span className="font-mono text-xs text-text-muted">{filteredRooms.length} phòng</span>
          </div>

          {filteredRooms.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-strong bg-surface/50 p-10 text-center space-y-2">
              <p className="text-sm font-medium text-text-secondary">
                Không tìm thấy phòng phù hợp
              </p>
              <p className="text-xs text-text-muted">
                Thử đổi từ khóa tìm kiếm hoặc tạo một phòng mới cho riêng bạn.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredRooms.map((room) => (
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
