import { useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Check,
  Copy,
  Crown,
  EyeOff,
  Globe,
  ListMusic,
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import { FloatingReaction, MockChatMessage, MockQueueItem } from '@/types/ui';
import { MOCK_MESSAGES, MOCK_QUEUE, MOCK_ROOMS } from '@/utils/mockData';

export function RoomPage() {
  const { roomCode } = useParams<{ roomCode: string }>();
  const room = MOCK_ROOMS.find((r) => r.roomCode === roomCode) ?? MOCK_ROOMS[0];

  const [isHost, setIsHost] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [zenMode, setZenMode] = useState(false);
  const [rightTab, setRightTab] = useState<'queue' | 'chat'>('queue');
  const [queue, setQueue] = useState<MockQueueItem[]>(MOCK_QUEUE);
  const [messages, setMessages] = useState<MockChatMessage[]>(MOCK_MESSAGES);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [copied, setCopied] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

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
      addedBy: 'Minh Anh',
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
        username: 'minh_chill',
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
          </div>
          <div className="flex items-center gap-2 text-xs text-text-muted">
            <span className="font-mono">#{room.roomCode}</span>
            <span>•</span>
            <span>{room.listenersCount} người đang nghe</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Member Avatars */}
          <div className="hidden sm:flex items-center -space-x-2 mr-1">
            <Avatar name={room.hostName} size="sm" isHost status="listening" />
            <Avatar name="Minh Anh" size="sm" status="listening" />
            <Avatar name="Hoàng Nam" size="sm" status="online" />
            <span className="ml-3 font-mono text-[11px] text-text-muted">+{room.listenersCount - 3}</span>
          </div>

          {/* Shared Pomodoro */}
          <PomodoroWidget isHost={isHost} />

          {/* Demo Role Switcher (Local UI Test) */}
          <Tooltip content="Chuyển vai trò thử nghiệm giao diện Host / Listener">
            <Button
              variant={isHost ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setIsHost((v) => !v)}
              className="h-8 text-xs"
            >
              <Crown className={cn('h-3.5 w-3.5', isHost ? 'text-accent' : 'text-text-subtle')} />
              {isHost ? 'Host' : 'Listener'}
            </Button>
          </Tooltip>

          {/* Zen Mode */}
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

          {/* Share Room */}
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
          room.themeGradient,
        )}
      >
        {/* Subtle decorative glow */}
        <div className="pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-primary/20 blur-3xl" />

        {/* Audio Visualizer Bars */}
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
            {currentTrack?.title ?? room.currentTrackTitle}
          </h2>
          <p className="text-xs text-text-muted">
            Chủ phòng: <span className="text-text-secondary font-medium">{room.hostName}</span> •
            Nhúng trình phát YouTube / SoundCloud sẽ hiển thị tại đây
          </p>
        </div>

        {/* Floating Reactions Overlay */}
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

        {/* Floating Reactions Bar */}
        <div className="relative z-10 mt-6">
          <ReactionBar onReact={handleReact} />
        </div>

        {/* Invite code pill for private rooms */}
        {room.isPrivate && room.inviteCode && (
          <button
            type="button"
            onClick={handleCopyInvite}
            className="relative z-10 mt-3 inline-flex items-center gap-1.5 rounded-full bg-black/40 border border-border px-3 py-1 font-mono text-[11px] text-accent-hover hover:bg-black/60 cursor-pointer"
          >
            <Copy className="h-3 w-3" />
            Mã mời: {room.inviteCode}
          </button>
        )}
      </section>

      {/* Player Controls */}
      <PlayerBar
        trackTitle={currentTrack?.title ?? room.currentTrackTitle}
        sourceType={currentTrack?.sourceType ?? room.currentTrackSource}
        isHost={isHost}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((v) => !v)}
        onSkip={handleSkipTrack}
      />

      {/* Ambient Mixer */}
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
