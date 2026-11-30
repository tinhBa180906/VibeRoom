import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  Music2,
  Search,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/layout';
import { CreateRoomModal } from '@/components/features/room/CreateRoomModal';
import { Badge, Button, Card, Input } from '@/components/ui';
import { getApiErrorMessage } from '@/services/api';
import { savedTrackService } from '@/services/savedTrack.service';

export function SavedTracksPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const { data: tracks = [], isLoading, isError, error } = useQuery({
    queryKey: ['saved-tracks'],
    queryFn: () => savedTrackService.list(),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => savedTrackService.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['saved-tracks'] });
    },
  });

  const filteredTracks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.trackTitle.toLowerCase().includes(q) ||
        t.sourceType.toLowerCase().includes(q) ||
        t.trackUrl.toLowerCase().includes(q),
    );
  }, [tracks, search]);

  const handleCopyLink = (id: string, url: string) => {
    void navigator.clipboard?.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
  };

  return (
    <AppShell onOpenCreateRoom={() => setCreateOpen(true)}>
      <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8 space-y-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-text-primary flex items-center gap-2">
              <Bookmark className="h-5 w-5 text-accent" />
              Nhạc đã lưu
            </h1>
            <p className="text-xs text-text-muted mt-1">
              Thư viện các bài hát yêu thích bạn đã đánh dấu khi nghe cùng bạn bè.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm trong danh sách đã lưu..."
              aria-label="Tìm bài hát đã lưu"
              className="pl-9"
            />
          </div>
        </header>

        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-20 rounded-xl border border-border bg-surface/70 animate-pulse"
              />
            ))}
          </div>
        ) : isError ? (
          <div className="rounded-xl border border-danger/30 bg-danger/10 p-6 text-center text-sm text-danger flex items-center justify-center gap-2">
            <AlertCircle className="h-4 w-4" />
            <span>{getApiErrorMessage(error, 'Không thể tải danh sách nhạc đã lưu')}</span>
          </div>
        ) : filteredTracks.length === 0 ? (
          <Card className="border-dashed p-10 text-center space-y-2">
            <Music2 className="mx-auto h-10 w-10 text-text-subtle" />
            <p className="text-sm font-medium text-text-secondary">
              {tracks.length === 0
                ? 'Bạn chưa lưu bài hát nào'
                : 'Không tìm thấy bài hát phù hợp'}
            </p>
            <p className="text-xs text-text-muted">
              Khi đang nghe nhạc trong phòng, bấm nút &ldquo;Lưu bài&rdquo; trên thanh trình phát để
              lưu lại tại đây.
            </p>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {filteredTracks.map((track) => (
              <Card
                key={track.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:border-border-strong transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-surface-elevated border border-border overflow-hidden">
                    {track.thumbnailUrl ? (
                      <img
                        src={track.thumbnailUrl}
                        alt={track.trackTitle}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Music2 className="h-5 w-5 text-primary-hover" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="primary" className="text-[10px]">
                        {track.sourceType}
                      </Badge>
                      <span className="font-mono text-[11px] text-text-subtle">
                        {new Date(track.savedAt).toLocaleDateString('vi-VN')}
                      </span>
                    </div>
                    <p className="truncate text-sm font-semibold text-text-primary">
                      {track.trackTitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopyLink(track.id, track.trackUrl)}
                    className="h-8 text-xs"
                  >
                    {copiedId === track.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-success" />
                        Đã chép
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Chép link
                      </>
                    )}
                  </Button>

                  <a
                    href={track.trackUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-text-muted hover:text-text-primary hover:bg-glass transition-colors"
                    title="Mở nguồn phát"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>

                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(track.id)}
                    aria-label="Xóa bài đã lưu"
                    className="h-8 w-8 text-text-muted hover:text-danger hover:bg-danger/15"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <CreateRoomModal open={createOpen} onOpenChange={setCreateOpen} />
    </AppShell>
  );
}

export default SavedTracksPage;
