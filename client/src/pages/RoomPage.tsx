import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Socket } from 'socket.io-client';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Crown,
  EyeOff,
  Flag,
  Globe,
  KeyRound,
  ListMusic,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Radio,
  Share2,
  UserX,
  Users,
} from 'lucide-react';
import { RoomLayout } from '@/components/layout';
import { AmbientMixer } from '@/components/features/ambient/AmbientMixer';
import { LiveChatBox } from '@/components/features/chat/LiveChatBox';
import { ReactionBar } from '@/components/features/chat/ReactionBar';
import { PlayerBar } from '@/components/features/player/PlayerBar';
import { PomodoroWidget } from '@/components/features/pomodoro/PomodoroWidget';
import { QueueList } from '@/components/features/queue/QueueList';
import { CreateRoomModal } from '@/components/features/room/CreateRoomModal';
import { ReportModal } from '@/components/features/room/ReportModal';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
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
import { createRoomSocket, ReactionType, SocketAckResponse } from '@/services/socket';
import { useAuthStore } from '@/stores/authStore';
import {
  PlaybackState,
  PomodoroMode,
  PomodoroState,
  RealtimeMessage,
  RealtimeQueueItem,
  RoomParticipantState,
  useRoomStore,
} from '@/stores/roomStore';

export function RoomPage() {
  const { roomCode = '' } = useParams<{ roomCode: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const inviteCodeParam = searchParams.get('inviteCode') ?? '';

  const currentUser = useAuthStore((s) => s.user);
  const authToken = useAuthStore((s) => s.token);

  const {
    connectionStatus,
    room: liveRoom,
    participants,
    isHost,
    isMuted,
    playbackState,
    pomodoroState,
    queueItems,
    messages,
    floatingReactions,
    toastError,
    setConnectionStatus,
    applyRoomState,
    setParticipants,
    applyHostChanged,
    setPlaybackState,
    setPomodoroState,
    setQueueItems,
    appendMessage,
    pushFloatingReaction,
    removeFloatingReaction,
    setToastError,
    resetRoomState,
  } = useRoomStore();

  const socketRef = useRef<Socket | null>(null);
  const reactionTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [inviteInput, setInviteInput] = useState(inviteCodeParam);
  const [zenMode, setZenMode] = useState(false);
  const [rightTab, setRightTab] = useState<'queue' | 'chat'>('queue');
  const [copied, setCopied] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    targetType: 'USER' | 'ROOM';
    targetId: string;
    targetLabel: string;
  } | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  // Step 1: Validate room access & fetch initial metadata via REST API
  const {
    data: initialRoom,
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

  const showTransientToast = (msg: string) => {
    setToastError(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastError(null), 4000);
  };

  // Step 2: Connect Socket.IO & register real-time listeners once REST access succeeds
  useEffect(() => {
    if (!initialRoom) return;

    setConnectionStatus('connecting');
    const socket = createRoomSocket(authToken);
    socketRef.current = socket;

    const joinRoom = () => {
      socket.emit(
        'room:join',
        {
          roomCode: initialRoom.roomCode,
          ...(inviteCodeParam ? { inviteCode: inviteCodeParam } : {}),
        },
        (ack: SocketAckResponse) => {
          if (!ack?.ok && ack?.error) {
            showTransientToast(ack.error.message);
          }
        },
      );
    };

    socket.on('connect', () => {
      setConnectionStatus('connected');
      joinRoom();
    });

    socket.io.on('reconnect_attempt', () => {
      setConnectionStatus('reconnecting');
    });

    socket.on('disconnect', () => {
      setConnectionStatus('disconnected');
    });

    socket.on(
      'room:state',
      (payload: {
        room: Parameters<typeof applyRoomState>[0]['room'];
        playbackState: PlaybackState;
        pomodoroState: PomodoroState;
        participants: RoomParticipantState[];
        queueItems: RealtimeQueueItem[];
        messages: RealtimeMessage[];
      }) => {
        applyRoomState(payload, currentUser?.id);
      },
    );

    socket.on('room:member_joined', (payload: { participants: RoomParticipantState[] }) => {
      setParticipants(payload.participants, currentUser?.id);
    });

    socket.on('room:member_left', (payload: { participants: RoomParticipantState[] }) => {
      setParticipants(payload.participants, currentUser?.id);
    });

    socket.on('room:member_muted', (payload: { participants: RoomParticipantState[] }) => {
      setParticipants(payload.participants, currentUser?.id);
    });

    socket.on(
      'room:host_changed',
      (payload: {
        newHostId: string;
        newHostUsername: string;
        participants: RoomParticipantState[];
      }) => {
        applyHostChanged(
          payload.newHostId,
          payload.newHostUsername,
          payload.participants,
          currentUser?.id,
        );
      },
    );

    socket.on('player:state_updated', (state: PlaybackState) => {
      setPlaybackState(state);
    });

    socket.on('queue:updated', (payload: { items: RealtimeQueueItem[] }) => {
      setQueueItems(payload.items);
    });

    socket.on('chat:message', (msg: RealtimeMessage) => {
      appendMessage(msg);
    });

    socket.on(
      'reaction:broadcast',
      (payload: { reactionType: ReactionType; username: string }) => {
        pushFloatingReaction(payload.reactionType, payload.username);
        const currentList = useRoomStore.getState().floatingReactions;
        const latest = currentList[currentList.length - 1];
        if (latest) {
          const timer = setTimeout(() => {
            removeFloatingReaction(latest.id);
            reactionTimersRef.current.delete(timer);
          }, 1800);
          reactionTimersRef.current.add(timer);
        }
      },
    );

    socket.on('pomodoro:state_updated', (state: PomodoroState) => {
      setPomodoroState(state);
    });

    socket.on('room:kicked', () => {
      socket.disconnect();
      resetRoomState();
      navigate('/', { replace: true });
    });

    socket.on('room:closed', () => {
      socket.disconnect();
      resetRoomState();
      navigate('/', { replace: true });
    });

    socket.on('socket:error', (payload: { code: string; message: string }) => {
      showTransientToast(payload.message);
    });

    const reactionTimers = reactionTimersRef.current;

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      for (const t of reactionTimers) clearTimeout(t);
      reactionTimers.clear();

      if (socket.connected) {
        socket.emit('room:leave', { roomId: initialRoom.id });
      }
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
      resetRoomState();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoom?.id, inviteCodeParam, authToken, currentUser?.id]);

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

  if (isError || !initialRoom) {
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

  const activeRoom = liveRoom ?? {
    id: initialRoom.id,
    roomCode: initialRoom.roomCode,
    title: initialRoom.title,
    genreTag: initialRoom.genreTag,
    themeId: initialRoom.themeId,
    isPrivate: initialRoom.isPrivate,
    status: initialRoom.status,
    hostId: initialRoom.host.id,
    host: initialRoom.host,
    isHost: initialRoom.isHost,
    inviteCode: initialRoom.inviteCode,
  };

  const activeParticipants = participants.length > 0 ? participants : initialRoom.participants;
  const activeIsHost = liveRoom ? isHost : initialRoom.isHost;

  const currentTrack =
    queueItems.find((q) => q.id === playbackState.trackId) ??
    queueItems.find((q) => q.status === 'PLAYING') ??
    queueItems.find((q) => q.status === 'WAITING') ??
    null;

  // --- Socket Emitters ---

  const handleHostSync = (trackId: string, status: 'PLAYING' | 'PAUSED', position: number) => {
    const nextState: PlaybackState = {
      trackId,
      status,
      position,
      serverTimestamp: Date.now(),
    };
    setPlaybackState(nextState);
    socketRef.current?.emit('player:sync', {
      roomId: activeRoom.id,
      trackId,
      status,
      position,
      clientTimestamp: Date.now(),
    });
  };

  const handleSkipTrack = () => {
    if (!activeIsHost) return;
    const waiting = queueItems.filter(
      (q) => q.status === 'WAITING' && q.id !== currentTrack?.id,
    );
    const nextTrack = waiting[0];
    if (!nextTrack) {
      if (currentTrack) {
        handleHostSync(currentTrack.id, 'PAUSED', 0);
      }
      return;
    }
    handleHostSync(nextTrack.id, 'PLAYING', 0);
  };

  const handleResync = () => {
    socketRef.current?.emit('player:resync', { roomId: activeRoom.id });
  };

  const handleTrackError = (queueItemId: string, errorCodeVal: string | number) => {
    socketRef.current?.emit('player:error', {
      roomId: activeRoom.id,
      queueItemId,
      errorCode: errorCodeVal,
    });
  };

  const handleAddTrack = (trackUrl: string) => {
    setQueueError(null);
    socketRef.current?.emit(
      'queue:add',
      { roomId: activeRoom.id, trackUrl },
      (ack: SocketAckResponse) => {
        if (!ack?.ok && ack?.error) {
          setQueueError(ack.error.message);
        }
      },
    );
  };

  const handleToggleUpvote = (queueItemId: string) => {
    socketRef.current?.emit('queue:upvote', { roomId: activeRoom.id, queueItemId });
  };

  const handleRemoveTrack = (queueItemId: string) => {
    socketRef.current?.emit('queue:remove', { roomId: activeRoom.id, queueItemId });
  };

  const handleReorderTracks = (orderedItemIds: string[]) => {
    socketRef.current?.emit('queue:reorder', { roomId: activeRoom.id, orderedItemIds });
  };

  const handleSendMessage = (content: string) => {
    setChatError(null);
    socketRef.current?.emit(
      'chat:send',
      { roomId: activeRoom.id, content },
      (ack: SocketAckResponse) => {
        if (!ack?.ok && ack?.error) {
          setChatError(ack.error.message);
        }
      },
    );
  };

  const handleReact = (reactionType: ReactionType) => {
    socketRef.current?.emit('reaction:send', { roomId: activeRoom.id, reactionType });
  };

  const handlePomodoroControl = (action: 'START' | 'PAUSE' | 'RESET', mode: PomodoroMode) => {
    socketRef.current?.emit('pomodoro:control', { roomId: activeRoom.id, action, mode });
  };

  const handleTransferHost = (targetUserId: string) => {
    socketRef.current?.emit('room:transfer_host', { roomId: activeRoom.id, targetUserId });
  };

  const handleMuteMember = (targetUserId: string, nextMuted: boolean) => {
    socketRef.current?.emit('room:mute_member', {
      roomId: activeRoom.id,
      targetUserId,
      isMuted: nextMuted,
    });
  };

  const handleKickMember = (targetUserId: string) => {
    socketRef.current?.emit('room:kick_member', { roomId: activeRoom.id, targetUserId });
  };

  const handleLeaveRoom = () => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('room:leave', { roomId: activeRoom.id });
    }
    navigate('/');
  };

  const handleCopyInvite = () => {
    const shareUrl =
      activeRoom.isPrivate && activeRoom.inviteCode
        ? `${window.location.origin}/room/${activeRoom.roomCode}?inviteCode=${activeRoom.inviteCode}`
        : `${window.location.origin}/room/${activeRoom.roomCode}`;
    void navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const isPlayingVisual = playbackState.status === 'PLAYING' && Boolean(currentTrack);

  const mainStage = (
    <div className="flex flex-1 flex-col min-h-0 p-4 gap-4">
      {/* Transient Socket Error Banner */}
      {toastError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border border-danger/40 bg-danger/15 px-3 py-2 text-xs text-danger"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{toastError}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastError(null)}
            className="text-[11px] underline cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Room Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface/85 backdrop-blur-md px-4 py-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-base font-bold text-text-primary">{activeRoom.title}</h1>
            {activeRoom.isPrivate ? (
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
            <Badge variant="primary">{activeRoom.genreTag}</Badge>
            {activeIsHost && <Badge variant="accent">Host</Badge>}
            <Badge
              variant={connectionStatus === 'connected' ? 'success' : 'outline'}
              className="text-[10px]"
            >
              {connectionStatus === 'connected'
                ? 'Live'
                : connectionStatus === 'reconnecting'
                  ? 'Đang kết nối lại...'
                  : 'Đang kết nối...'}
            </Badge>
          </div>
          <div className="flex items-center gap-2 text-xs text-text-muted">
            <span className="font-mono">#{activeRoom.roomCode}</span>
            <span>•</span>
            <span>{activeParticipants.length}/50 thành viên</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Participants Button (opens Moderation & Member Dialog) */}
          <button
            type="button"
            onClick={() => setMembersOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-elevated/80 px-2.5 py-1 hover:border-border-accent transition-colors cursor-pointer"
            title="Xem danh sách thành viên & kiểm duyệt"
          >
            <div className="hidden sm:flex items-center -space-x-2">
              {activeParticipants.slice(0, 3).map((p) => (
                <Avatar
                  key={p.id}
                  src={p.avatarUrl ?? undefined}
                  name={p.username}
                  size="sm"
                  isHost={p.isHost}
                  status="listening"
                />
              ))}
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-xs text-text-secondary">
              <Users className="h-3.5 w-3.5 text-primary-hover" />
              {activeParticipants.length}
            </span>
          </button>

          <PomodoroWidget
            isHost={activeIsHost}
            state={pomodoroState}
            onControl={handlePomodoroControl}
          />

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
                Đã chép
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" />
                Mời bạn
              </>
            )}
          </Button>

          <Tooltip content="Báo cáo phòng vi phạm">
            <Button
              variant="ghost"
              size="icon"
              onClick={() =>
                setReportTarget({
                  targetType: 'ROOM',
                  targetId: activeRoom.id,
                  targetLabel: `${activeRoom.title} (#${activeRoom.roomCode})`,
                })
              }
              aria-label="Báo cáo phòng"
              className="h-8 w-8 text-text-muted hover:text-danger"
            >
              <Flag className="h-4 w-4" />
            </Button>
          </Tooltip>

          <Tooltip content="Rời khỏi phòng">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleLeaveRoom}
              aria-label="Rời phòng"
              className="h-8 w-8 text-text-muted hover:text-danger"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </Tooltip>
        </div>
      </header>

      {/* Center Ambient Visual Stage */}
      <section
        className={cn(
          'relative flex-1 min-h-[220px] overflow-hidden rounded-2xl border border-border-strong bg-gradient-to-br p-6 flex flex-col items-center justify-center text-center shadow-glass',
          getRoomThemeGradient(activeRoom.themeId),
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
                isPlayingVisual ? 'animate-eq-bar opacity-90' : 'opacity-30',
              )}
            />
          ))}
        </div>

        <div className="relative z-10 max-w-lg space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-black/35 border border-border px-3 py-1 text-[11px] text-text-secondary">
            <Radio className="h-3.5 w-3.5 text-primary-hover" />
            <span>{isPlayingVisual ? 'Đang phát đồng bộ trực tiếp' : 'Đang tạm dừng'}</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-text-primary">
            {currentTrack?.trackTitle ?? 'Thêm link YouTube / SoundCloud vào Hàng chờ để bắt đầu'}
          </h2>
          <p className="text-xs text-text-muted">
            Chủ phòng:{' '}
            <span className="text-text-secondary font-medium">@{activeRoom.host.username}</span>
          </p>
        </div>

        {/* Floating Reactions Overlay */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {floatingReactions.map((r) => (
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

        {activeRoom.isPrivate && activeRoom.inviteCode && (
          <button
            type="button"
            onClick={handleCopyInvite}
            className="relative z-10 mt-3 inline-flex items-center gap-1.5 rounded-full bg-black/40 border border-border px-3 py-1 font-mono text-[11px] text-accent-hover hover:bg-black/60 cursor-pointer"
          >
            <Copy className="h-3 w-3" />
            Mã mời (Host): {activeRoom.inviteCode}
          </button>
        )}
      </section>

      <PlayerBar
        currentTrack={currentTrack}
        playbackState={playbackState}
        isHost={activeIsHost}
        onHostSync={handleHostSync}
        onSkip={handleSkipTrack}
        onResync={handleResync}
        onTrackError={handleTrackError}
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
            Hàng chờ ({queueItems.length})
          </TabsTrigger>
          <TabsTrigger value="chat">
            <MessageSquare className="h-3.5 w-3.5" />
            Trò chuyện ({messages.length})
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="queue" className="min-h-0">
        <QueueList
          items={queueItems}
          currentUserId={currentUser?.id}
          isHost={activeIsHost}
          errorMessage={queueError}
          onToggleUpvote={handleToggleUpvote}
          onAddTrack={handleAddTrack}
          onRemoveTrack={handleRemoveTrack}
          onReorderTracks={handleReorderTracks}
        />
      </TabsContent>

      <TabsContent value="chat" className="min-h-0">
        <LiveChatBox
          messages={messages}
          isMuted={isMuted}
          errorMessage={chatError}
          onSendMessage={handleSendMessage}
        />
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

      {reportTarget && (
        <ReportModal
          open={Boolean(reportTarget)}
          onOpenChange={(next) => {
            if (!next) setReportTarget(null);
          }}
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          targetLabel={reportTarget.targetLabel}
        />
      )}

      {/* Participants & Host Moderation Dialog */}
      <Dialog open={membersOpen} onOpenChange={setMembersOpen}>
        <DialogContent onClose={() => setMembersOpen(false)}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary-hover" />
              Thành viên trong phòng ({activeParticipants.length})
            </DialogTitle>
            <DialogDescription>
              {activeIsHost
                ? 'Bạn là Chủ phòng: có thể chuyển quyền Host, tắt chat hoặc mời thành viên ra khỏi phòng.'
                : 'Danh sách thành viên đang nghe nhạc đồng bộ cùng bạn.'}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
            {activeParticipants.map((p) => {
              const isSelf = p.userId === currentUser?.id;
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/50 p-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={p.avatarUrl ?? undefined}
                      name={p.username}
                      size="sm"
                      isHost={p.isHost}
                      status="listening"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-text-primary flex items-center gap-1.5">
                        @{p.username}
                        {p.isHost && <Badge variant="accent">Host</Badge>}
                        {isSelf && <Badge variant="outline">Bạn</Badge>}
                        {p.isMuted && <Badge variant="danger">Muted</Badge>}
                      </p>
                    </div>
                  </div>

                  {!isSelf && (
                    <div className="flex items-center gap-1 shrink-0">
                      {activeIsHost && (
                        <>
                          <Tooltip content="Chuyển quyền Host">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleTransferHost(p.userId)}
                              aria-label={`Chuyển quyền Host cho ${p.username}`}
                              className="h-7 w-7 text-accent hover:bg-accent/15"
                            >
                              <Crown className="h-3.5 w-3.5" />
                            </Button>
                          </Tooltip>

                          <Tooltip content={p.isMuted ? 'Mở lại chat' : 'Tắt chat'}>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleMuteMember(p.userId, !p.isMuted)}
                              aria-label={
                                p.isMuted ? `Mở chat cho ${p.username}` : `Tắt chat ${p.username}`
                              }
                              className="h-7 w-7 text-text-muted hover:text-text-primary"
                            >
                              {p.isMuted ? (
                                <Mic className="h-3.5 w-3.5 text-success" />
                              ) : (
                                <MicOff className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </Tooltip>

                          <Tooltip content="Mời ra khỏi phòng">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleKickMember(p.userId)}
                              aria-label={`Mời ${p.username} ra khỏi phòng`}
                              className="h-7 w-7 text-danger hover:bg-danger/15"
                            >
                              <UserX className="h-3.5 w-3.5" />
                            </Button>
                          </Tooltip>
                        </>
                      )}

                      <Tooltip content="Báo cáo thành viên">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setMembersOpen(false);
                            setReportTarget({
                              targetType: 'USER',
                              targetId: p.userId,
                              targetLabel: `@${p.username}`,
                            });
                          }}
                          aria-label={`Báo cáo ${p.username}`}
                          className="h-7 w-7 text-text-muted hover:text-danger"
                        >
                          <Flag className="h-3.5 w-3.5" />
                        </Button>
                      </Tooltip>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default RoomPage;
