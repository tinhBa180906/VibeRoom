import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  EyeOff,
  Globe,
  KeyRound,
  ListMusic,
  Loader2,
  Lock,
  MessageSquare,
  Radio,
  Share2,
} from 'lucide-react';
import { RoomLayout } from '@/components/layout';
import { AmbientMixer } from '@/components/features/ambient/AmbientMixer';
import { LiveChatBox } from '@/components/features/chat/LiveChatBox';
import { ReactionBar } from '@/components/features/chat/ReactionBar';
import { PlayerBar } from '@/components/features/player/PlayerBar';
import { PomodoroWidget } from '@/components/features/pomodoro/PomodoroWidget';
import { QueueList } from '@/components/features/queue/QueueList';
import { CreateRoomModal } from '@/components/features/room/CreateRoomModal';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import { getApiErrorCode, getApiErrorMessage } from '@/services/api';
import { getRoomThemeGradient, roomService } from '@/services/room.service';
import { FloatingReaction, MockChatMessage, MockQueueItem } from '@/types/ui';
import { MOCK_MESSAGES, MOCK_QUEUE } from '@/utils/mockData';

export function RoomPage() {
  const { roomCode = '' } = useParams<{ roomCode: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const inviteCodeParam = searchParams.get('inviteCode') ?? '';

  const [inviteInput, setInviteInput] = useState(inviteCodeParam);
  const [isPlaying, setIsPlaying] = useState(true);
  const [zenMode, setZenMode] = useState(false);
  const [rightTab, setRightTab] = useState<'queue' | 'chat'>('queue');
  const [queue, setQueue] = useState<MockQueueItem[]>(MOCK_QUEUE);
  const [messages, setMessages] = useState<MockChatMessage[]>(MOCK_MESSAGES);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [copied, setCopied] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const {
    data: room,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ['room', roomCode, inviteCodeParam],
    queryFn: () => roomService.getRoomByCode(roomCode, inviteCodeParam || undefined),
    enabled: Boolean(roomCode),
    retry: false,
  });

  const errorCode = isError ? getApiErrorCode(error) : undefined;

  const handleSubmitInvite = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inviteInput.trim().toUpperCase();
    if (!trimmed) return;
    setSearchParams({ inviteCode: trimmed });
  };

  if (isLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background text-text-muted">
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin text-primary-hover" />
          <span>Đang kết nối vào phòng #{roomCode}...</span>
        </div>
      </div>
    );
  }

  if (isError && errorCode === 'INVALID_INVITE_CODE') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md border-border-strong">
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/15 border border-accent/40 text-accent-hover">
              <KeyRound className="h-6 w-6" />
            </div>
            <CardTitle>Phòng riêng tư (#{roomCode})</CardTitle>
            <CardDescription>
              Vui lòng nhập mã mời từ Chủ phòng để truy cập không gian này.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {inviteCodeParam && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-xs text-danger"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>Mã mời không hợp lệ, vui lòng kiểm tra lại.</span>
              </div>
            )}
            <form onSubmit={handleSubmitInvite} className="space-y-3">
              <Input
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                placeholder="Nhập mã mời (ví dụ: VIBE2026)"
                maxLength={16}
                required
                className="font-mono uppercase text-center tracking-widest"
              />
              <Button type="submit" variant="primary" size="lg" className="w-full">
                Xác nhận mã mời
              </Button>
            </form>
            <div className="text-center">
              <Link
                to="/"
                className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-text-primary"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Quay lại Sảnh chờ
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isError || !room) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md border-danger/40 text-center p-6 space-y-4">
          <AlertCircle className="mx-auto h-10 w-10 text-danger" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-text-primary">Không thể truy cập phòng</h2>
            <p className="text-xs text-text-muted">
              {getApiErrorMessage(error, 'Phòng không tồn tại hoặc đã đóng.')}
            </p>
          </div>
          <Link to="/">
            <Button variant="primary" size="md">
              <ArrowLeft className="h-4 w-4" />
              Về Sảnh chờ
            </Button>
          </Link>
        </Card>
      </div>
    );
  }

  const isHost = room.isHost;
  const currentTrack = queue.find((q) => q.status === 'PLAYING') ?? queue[0];

  const handleToggleUpvote = (id: string) => {
    setQueue((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextUpvoted = !item.hasUpvoted;
        return {
          ...item,
          hasUpvoted: nextUpvoted,
          upvotesCount: item.upvotesCount + (nextUpvoted ? 1 : -1),
        };
      }),
    );
  };

  const handleAddTrack = (url: string) => {
    const isSoundCloud = url.toLowerCase().includes('soundcloud');
    const newItem: MockQueueItem = {
      id: `q-${Date.now()}`,
      title: `Bài hát đề xuất (${isSoundCloud ? 'SoundCloud' : 'YouTube'})`,
      sourceType: isSoundCloud ? 'SOUNDCLOUD' : 'YOUTUBE',
      durationSec: 210,
      addedBy: room.host.username,
      upvotesCount: 1,
      hasUpvoted: true,
      status: 'WAITING',
    };
    setQueue((prev) => [...prev, newItem]);
  };

  const handleRemoveTrack = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSkipTrack = () => {
    setQueue((prev) => {
      const waiting = prev.filter((item) => item.status === 'WAITING');
      if (waiting.length === 0) return prev;
      const nextTrack = waiting[0];
      return prev
        .filter((item) => item.status !== 'PLAYING')
        .map((item) => (item.id === nextTrack.id ? { ...item, status: 'PLAYING' } : item));
    });
  };

  const handleSendMessage = (content: string) => {
    const now = new Date();
    const timestamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setMessages((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        type: 'TEXT',
        username: 'you',
        content,
        timestamp,
      },
    ]);
  };

  const handleReact = (emoji: string) => {
    const id = `react-${Date.now()}-${Math.random()}`;
    const leftPct = 15 + Math.floor(Math.random() * 70);
    setReactions((prev) => [...prev, { id, emoji, leftPct }]);
    setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 1800);
  };

  const handleCopyInvite = () => {
    const shareUrl =
      room.isPrivate && room.inviteCode
        ? `${window.location.origin}/room/${room.roomCode}?inviteCode=${room.inviteCode}`
        : `${window.location.origin}/room/${room.roomCode}`;
    void navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const mainStage = (
    <div className="flex flex-1 flex-col min-h-0 p-4 gap-4">
      {/* Room Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface/85 backdrop-blur-md px-4 py-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-base font-bold text-text-primary">{room.title}</h1>
            {room.isPrivate ? (
              <Badge variant="accent">
                <Lock className="h-3 w-3" />
                Private
              </Badge>
            ) : (
              <Badge variant="success">
                <Globe className="h-3 w-3" />
                Public
              </Badge>
            )}
            <Badge variant="primary">{room.genreTag}</Badge>
            {isHost && <Badge variant="accent">Host</Badge>}
          </div>
          <div className="flex items-center gap-2 text-xs text-text-muted">
            <span className="font-mono">#{room.roomCode}</span>
            <span>•</span>
            <span>
              {room.participantCount}/{room.maxParticipants} thành viên
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Real Participants Avatars */}
          <div className="hidden sm:flex items-center -space-x-2 mr-1">
            {room.participants.slice(0, 4).map((p) => (
              <Avatar
                key={p.id}
                src={p.avatarUrl ?? undefined}
                name={p.username}
                size="sm"
                isHost={p.isHost}
                status="listening"
              />
            ))}
            {room.participants.length > 4 && (
              <span className="ml-3 font-mono text-[11px] text-text-muted">
                +{room.participants.length - 4}
              </span>
            )}
          </div>

          <PomodoroWidget isHost={isHost} />

          <Tooltip content={zenMode ? 'Hiện khung Chat & Hàng chờ' : 'Bật Zen Mode (ẩn khung phải)'}>
            <Button
              variant={zenMode ? 'primary' : 'ghost'}
              size="sm"
              onClick={() => setZenMode((v) => !v)}
              className="hidden lg:inline-flex h-8 text-xs"
            >
              <EyeOff className="h-3.5 w-3.5" />
              Zen
            </Button>
          </Tooltip>

          <Button variant="outline" size="sm" onClick={handleCopyInvite} className="h-8 text-xs">
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-success" />
                Đã sao chép
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" />
                Mời bạn
              </>
            )}
          </Button>
        </div>
      </header>

      {/* Center Ambient Visual Stage */}
      <section
        className={cn(
          'relative flex-1 min-h-[220px] overflow-hidden rounded-2xl border border-border-strong bg-gradient-to-br p-6 flex flex-col items-center justify-center text-center shadow-glass',
          getRoomThemeGradient(room.themeId),
        )}
      >
        <div className="pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-primary/20 blur-3xl" />

        <div className="relative z-10 mb-5 flex h-16 items-end gap-1.5" aria-hidden="true">
          {[0.55, 0.9, 0.45, 1, 0.7, 0.85, 0.5, 0.95, 0.6].map((height, idx) => (
            <span
              key={idx}
              style={{
                height: `${Math.round(height * 100)}%`,
                animationDelay: `${idx * 120}ms`,
              }}
              className={cn(
                'w-1.5 rounded-full bg-gradient-to-t from-primary to-accent transition-opacity',
                isPlaying ? 'animate-eq-bar opacity-90' : 'opacity-30',
              )}
            />
          ))}
        </div>

        <div className="relative z-10 max-w-lg space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-black/35 border border-border px-3 py-1 text-[11px] text-text-secondary">
            <Radio className="h-3.5 w-3.5 text-primary-hover" />
            <span>{isPlaying ? 'Đang phát đồng bộ trực tiếp' : 'Đang tạm dừng'}</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-text-primary">
            {currentTrack?.title ?? 'Chưa có bài hát nào trong hàng chờ'}
          </h2>
          <p className="text-xs text-text-muted">
            Chủ phòng: <span className="text-text-secondary font-medium">@{room.host.username}</span>{' '}
            • Đồng bộ phát nhạc Socket.IO sẽ kết nối ở Chặng 5.2
          </p>
        </div>

        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {reactions.map((r) => (
            <span
              key={r.id}
              style={{ left: `${r.leftPct}%` }}
              className="animate-float-up absolute bottom-12 text-2xl select-none"
            >
              {r.emoji}
            </span>
          ))}
        </div>

        <div className="relative z-10 mt-6">
          <ReactionBar onReact={handleReact} />
        </div>

        {room.isPrivate && room.inviteCode && (
          <button
            type="button"
            onClick={handleCopyInvite}
            className="relative z-10 mt-3 inline-flex items-center gap-1.5 rounded-full bg-black/40 border border-border px-3 py-1 font-mono text-[11px] text-accent-hover hover:bg-black/60 cursor-pointer"
          >
            <Copy className="h-3 w-3" />
            Mã mời (Host): {room.inviteCode}
          </button>
        )}
      </section>

      <PlayerBar
        trackTitle={currentTrack?.title ?? 'Chưa có bài hát'}
        sourceType={currentTrack?.sourceType ?? 'YOUTUBE'}
        isHost={isHost}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((v) => !v)}
        onSkip={handleSkipTrack}
      />

      <AmbientMixer />
    </div>
  );

  const collaborationPanel = (
    <Tabs
      value={rightTab}
      onValueChange={(v) => setRightTab(v as 'queue' | 'chat')}
      className="h-full"
    >
      <div className="border-b border-border p-3">
        <TabsList className="w-full">
          <TabsTrigger value="queue">
            <ListMusic className="h-3.5 w-3.5" />
            Hàng chờ ({queue.length})
          </TabsTrigger>
          <TabsTrigger value="chat">
            <MessageSquare className="h-3.5 w-3.5" />
            Trò chuyện ({messages.length})
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="queue" className="min-h-0">
        <QueueList
          items={queue}
          isHost={isHost}
          onToggleUpvote={handleToggleUpvote}
          onAddTrack={handleAddTrack}
          onRemoveTrack={handleRemoveTrack}
        />
      </TabsContent>

      <TabsContent value="chat" className="min-h-0">
        <LiveChatBox messages={messages} onSendMessage={handleSendMessage} />
      </TabsContent>
    </Tabs>
  );

  return (
    <>
      <RoomLayout
        mainStage={mainStage}
        collaborationPanel={collaborationPanel}
        zenMode={zenMode}
        onOpenCreateRoom={() => setCreateOpen(true)}
      />
      <CreateRoomModal open={createOpen} onOpenChange={setCreateOpen} />
    </>
  );
}

export default RoomPage;
