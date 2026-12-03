import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Socket } from 'socket.io-client';
import {
  AlertCircle,
  Armchair,
  ArrowLeft,
  Check,
  Copy,
  Crown,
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
  Minimize2,
  MoreVertical,
  Share2,
  UserX,
  Users,
} from 'lucide-react';
import { RoomLayout } from '@/components/layout';
import { LiveChatBox } from '@/components/features/chat/LiveChatBox';
import { ReactionBar } from '@/components/features/chat/ReactionBar';
import { AmbientBackdrop } from '@/components/features/player/AmbientBackdrop';
import { DeskCompanionWidget } from '@/components/features/player/DeskCompanionWidget';
import { MediaStage } from '@/components/features/player/MediaStage';
import { PomodoroWidget } from '@/components/features/pomodoro/PomodoroWidget';
import {
  AddTrackMeta,
  QueueList,
  ReorderQueueCallbacks,
} from '@/components/features/queue/QueueList';
import { ActivityIconGlyph } from '@/components/features/room/ActivityIconGlyph';
import { CreateRoomModal } from '@/components/features/room/CreateRoomModal';
import { FloatingReactionsOverlay } from '@/components/features/room/FloatingReactionsOverlay';
import { ReportModal } from '@/components/features/room/ReportModal';
import { SeatMapPanel } from '@/components/features/room/SeatMapPanel';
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
import { getApiErrorCode, getApiErrorMessage } from '@/services/api';
import { buildAccentCssVariables, useArtworkAccent } from '@/hooks/useArtworkAccent';
import { useDeskCompanionPiP } from '@/hooks/useDeskCompanionPiP';
import { usePlayerClockStore } from '@/hooks/useSyncedLyrics';
import { roomService } from '@/services/room.service';
import { createRoomSocket, ReactionType, SocketAckResponse } from '@/services/socket';
import { useAuthStore } from '@/stores/authStore';
import {
  ActivityIcon,
  getSeatZoneLabel,
  PlaybackState,
  PomodoroMode,
  PomodoroState,
  RealtimeMessage,
  RealtimeQueueItem,
  RoomParticipantState,
  RoomPresence,
  RoomSeatId,
  useRoomStore,
} from '@/stores/roomStore';

function deriveArtworkUrl(track: RealtimeQueueItem | null): string | null {
  if (!track) return null;
  if (track.thumbnailUrl) return track.thumbnailUrl;

  // Fallback client-side extraction for YouTube URLs without saved thumbnailUrl
  try {
    const parsed = new URL(track.trackUrl);
    const host = parsed.hostname.toLowerCase();
    let videoId: string | null = null;
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
    } else if (host.includes('youtube.com')) {
      videoId = parsed.searchParams.get('v');
    }
    if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
    }
  } catch {
    // Ignore malformed URL
  }
  return null;
}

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
    presences,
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
    setPresences,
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
  const [focusLyricsOpen, setFocusLyricsOpen] = useState(true);
  const [lyricsPickerTrackId, setLyricsPickerTrackId] = useState<string | null>(null);
  const [stageDisplayMode, setStageDisplayMode] = useState<'artwork' | 'video'>('artwork');
  const [cinemaBackdropMode, setCinemaBackdropMode] = useState(false);
  const [isDesktopLg, setIsDesktopLg] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(min-width: 1024px)');
    const handleChange = (e: MediaQueryListEvent) => setIsDesktopLg(e.matches);
    mql.addEventListener('change', handleChange);
    return () => mql.removeEventListener('change', handleChange);
  }, []);
  const [rightTab, setRightTab] = useState<'queue' | 'chat'>('queue');
  const [copied, setCopied] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [seatMapOpen, setSeatMapOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const mobileMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!mobileMoreOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (mobileMoreRef.current && !mobileMoreRef.current.contains(e.target as Node)) {
        setMobileMoreOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [mobileMoreOpen]);
  const {
    isSupported: isPipSupported,
    isOpen: isPipOpen,
    pipContainer,
    toggleCompanion,
  } = useDeskCompanionPiP();

  const currentTrack =
    queueItems.find((q) => q.id === playbackState.trackId) ??
    queueItems.find((q) => q.status === 'PLAYING') ??
    queueItems.find((q) => q.status === 'WAITING') ??
    null;

  const isLyricsPickerOpen = Boolean(
    currentTrack?.id && lyricsPickerTrackId === currentTrack.id,
  );

  const handleOpenLyricsPicker = () => {
    if (!currentTrack?.id) return;
    setZenMode(true);
    setFocusLyricsOpen(true);
    setLyricsPickerTrackId(currentTrack.id);
  };

  const handleLyricsPickerOpenChange = (open: boolean) => {
    setLyricsPickerTrackId(open && currentTrack?.id ? currentTrack.id : null);
  };

  const hasYouTubeVideo = Boolean(currentTrack && currentTrack.sourceType !== 'SOUNDCLOUD');
  const isCinemaGlassActive = cinemaBackdropMode && hasYouTubeVideo && isDesktopLg;

  const handleToggleCinemaGlass = () => {
    if (!hasYouTubeVideo || !isDesktopLg) return;
    setCinemaBackdropMode((prev) => {
      const next = !prev;
      if (next) {
        setZenMode(true);
        setFocusLyricsOpen(true);
        setStageDisplayMode('artwork');
      }
      return next;
    });
  };

  const handleStageDisplayModeChange = (mode: 'artwork' | 'video') => {
    setStageDisplayMode(mode);
    if (mode === 'video') {
      setCinemaBackdropMode(false);
    }
  };

  const resolvedArtworkUrl = deriveArtworkUrl(currentTrack);
  const artworkAccent = useArtworkAccent(resolvedArtworkUrl, currentTrack?.trackUrl);
  const [reportTarget, setReportTarget] = useState<{
    targetType: 'USER' | 'ROOM';
    targetId: string;
    targetLabel: string;
  } | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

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
        presences?: RoomPresence[];
        queueItems: RealtimeQueueItem[];
        messages: RealtimeMessage[];
      }) => {
        applyRoomState(payload, currentUser?.id);
      },
    );

    socket.on('room:presence_updated', (payload: { presences: RoomPresence[] }) => {
      setPresences(payload.presences, currentUser?.id);
    });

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
        if (payload.newHostId === currentUser?.id) {
          setQueueError(null);
        }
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
          }, latest.durationMs + 80);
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
      <div className="flex h-screen w-full items-center justify-center bg-[#09090d] text-text-muted">
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin text-primary-hover" />
          <span>Đang kết nối vào phòng #{roomCode}...</span>
        </div>
      </div>
    );
  }

  if (isError && errorCode === 'INVALID_INVITE_CODE') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090d] p-4">
        <Card className="w-full max-w-md border-white/10 bg-white/[0.04] backdrop-blur-2xl">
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
      <div className="flex min-h-screen items-center justify-center bg-[#09090d] p-4">
        <Card className="w-full max-w-md border-danger/40 bg-white/[0.04] backdrop-blur-2xl text-center p-6 space-y-4">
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
  const isPlayingVisual = playbackState.status === 'PLAYING' && Boolean(currentTrack);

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

  const handleCompanionTogglePlay = () => {
    if (!activeIsHost || !currentTrack) return;
    const livePos = usePlayerClockStore.getState().currentTime;
    const fallbackPos =
      playbackState.status === 'PLAYING'
        ? playbackState.position +
          Math.max(0, (Date.now() - playbackState.serverTimestamp) / 1000)
        : playbackState.position;
    const currentPos = livePos > 0 ? livePos : fallbackPos;
    const nextStatus = playbackState.status === 'PLAYING' ? 'PAUSED' : 'PLAYING';
    handleHostSync(currentTrack.id, nextStatus, currentPos);
  };

  const handleSkipTrack = () => {
    if (!activeIsHost || !currentTrack) return;
    socketRef.current?.emit('player:skip', {
      roomId: activeRoom.id,
      trackId: currentTrack.id,
    });
  };

  const handleTrackEnded = (endedTrackId: string) => {
    if (!activeIsHost) return;
    socketRef.current?.emit('player:ended', {
      roomId: activeRoom.id,
      trackId: endedTrackId,
    });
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

  const handleAddTrack = (trackUrl: string, meta?: AddTrackMeta) => {
    setQueueError(null);
    socketRef.current?.emit(
      'queue:add',
      {
        roomId: activeRoom.id,
        trackUrl,
        ...(meta?.trackTitle ? { trackTitle: meta.trackTitle } : {}),
        ...(meta?.thumbnailUrl !== undefined ? { thumbnailUrl: meta.thumbnailUrl } : {}),
        ...(meta?.durationSec && meta.durationSec > 0 ? { durationSec: meta.durationSec } : {}),
      },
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

  const handleReorderTracks = (
    orderedItemIds: string[],
    callbacks?: ReorderQueueCallbacks,
  ) => {
    if (!socketRef.current?.connected) {
      const msg = 'Mất kết nối máy chủ — đã hoàn tác thứ tự hàng chờ';
      callbacks?.onError?.(msg);
      showTransientToast(msg);
      return;
    }

    const previousQueueItems = useRoomStore.getState().queueItems;
    const playing = previousQueueItems.find((i) => i.status === 'PLAYING');
    const rawWaiting = previousQueueItems.filter((i) => i.id !== playing?.id);
    const waitingMap = new Map(rawWaiting.map((i) => [i.id, i]));
    const nextWaiting: RealtimeQueueItem[] = [];
    const seen = new Set<string>();

    for (const id of orderedItemIds) {
      const matched = waitingMap.get(id);
      if (matched && !seen.has(id)) {
        seen.add(id);
        nextWaiting.push(matched);
      }
    }
    for (const w of rawWaiting) {
      if (!seen.has(w.id)) {
        nextWaiting.push(w);
      }
    }

    setQueueItems(playing ? [playing, ...nextWaiting] : nextWaiting);

    socketRef.current.emit(
      'queue:reorder',
      { roomId: activeRoom.id, orderedItemIds },
      (ack: SocketAckResponse) => {
        if (ack?.ok) {
          callbacks?.onSuccess?.();
        } else {
          setQueueItems(previousQueueItems);
          const errMsg = ack?.error?.message ?? 'Không thể sắp xếp hàng chờ — đã hoàn tác';
          callbacks?.onError?.(errMsg);
          showTransientToast(errMsg);
        }
      },
    );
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

  const handleSelectSeat = (seatId: RoomSeatId | null) => {
    socketRef.current?.emit(
      'room:seat_select',
      { roomId: activeRoom.id, seatId },
      (ack: SocketAckResponse) => {
        if (!ack?.ok && ack?.error) {
          showTransientToast(ack.error.message);
        }
      },
    );
  };

  const handleUpdateActivity = (
    activity: string | null,
    activityIcon?: ActivityIcon | null,
  ) => {
    socketRef.current?.emit(
      'room:activity_update',
      {
        roomId: activeRoom.id,
        activity,
        ...(activityIcon !== undefined ? { activityIcon } : {}),
      },
      (ack: SocketAckResponse) => {
        if (!ack?.ok && ack?.error) {
          showTransientToast(ack.error.message);
        }
      },
    );
  };

  const myPresence = currentUser
    ? presences.find((p) => p.userId === currentUser.id)
    : undefined;
  const mySeatZone = getSeatZoneLabel(myPresence?.seatId);
  const seatedCount = presences.filter((p) => Boolean(p.seatId)).length;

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

  const mainStage = (
    <div className="relative flex flex-1 flex-col min-h-0 overflow-hidden">
      {/* Slim Single-Row Transparent Top Bar (Responsive Mobile-Safe + Full Desktop) */}
      <header className="relative z-20 flex h-12 sm:h-14 shrink-0 items-center justify-between gap-2 sm:gap-3 border-b border-white/[0.05] bg-transparent px-3 sm:px-5 min-w-0">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5 overflow-hidden">
          <Tooltip
            side="bottom"
            content={
              connectionStatus === 'connected' ? 'Đã kết nối thời gian thực' : 'Đang kết nối...'
            }
          >
            <span
              style={
                connectionStatus === 'connected'
                  ? {
                      backgroundColor: 'var(--vibe-accent, #34d399)',
                      boxShadow: '0 0 8px rgba(var(--vibe-accent-rgb, 52, 211, 153), 0.7)',
                    }
                  : undefined
              }
              className={`h-2 w-2 shrink-0 rounded-full transition-colors duration-700 ${
                connectionStatus === 'connected' ? '' : 'bg-accent animate-pulse'
              }`}
            />
          </Tooltip>
          <h1 className="min-w-0 truncate text-sm sm:text-base font-semibold tracking-tight text-white">
            {activeRoom.title}
          </h1>
          <Badge
            variant="outline"
            className="hidden md:inline-flex border-white/12 bg-white/[0.05] text-[10px] text-white/80 shrink-0"
          >
            {activeRoom.genreTag}
          </Badge>
          {activeRoom.isPrivate ? (
            <Lock className="h-3.5 w-3.5 text-accent shrink-0" aria-label="Phòng riêng tư" />
          ) : (
            <Globe
              className="hidden sm:inline-block h-3.5 w-3.5 text-white/40 shrink-0"
              aria-label="Phòng công khai"
            />
          )}
          <span className="hidden xl:inline font-mono text-xs text-white/45 shrink-0">
            #{activeRoom.roomCode}
          </span>
          {activeRoom.isPrivate && activeRoom.inviteCode && (
            <Tooltip side="bottom" content="Sao chép mã mời phòng riêng tư">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="hidden sm:inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] text-accent-hover hover:bg-white/10 shrink-0 cursor-pointer"
              >
                <Copy className="h-2.5 w-2.5" />
                {activeRoom.inviteCode}
              </button>
            </Tooltip>
          )}
        </div>

        {/* Clean Compact Icon Actions */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <PomodoroWidget
            isHost={activeIsHost}
            state={pomodoroState}
            onControl={handlePomodoroControl}
          />

          <Tooltip
            side="bottom"
            content={
              myPresence?.activity
                ? `${myPresence.activity}${mySeatZone ? ` · ${mySeatZone}` : ''}`
                : mySeatZone
                  ? `Đang ngồi: ${mySeatZone}`
                  : 'Không gian chỗ ngồi & Trạng thái hoạt động'
            }
          >
            <button
              type="button"
              onClick={() => setSeatMapOpen(true)}
              aria-label="Mở sơ đồ chỗ ngồi không gian"
              className="liquid-glass-pill relative inline-flex h-9 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-full px-2 sm:px-2.5 text-xs text-white/85 hover:text-white cursor-pointer"
            >
              {myPresence?.activity ? (
                <ActivityIconGlyph
                  icon={myPresence.activityIcon}
                  className="h-3.5 w-3.5 text-white/80"
                />
              ) : (
                <Armchair className="h-3.5 w-3.5 text-white/75" />
              )}
              <span className="hidden md:inline max-w-[140px] truncate font-medium">
                {myPresence?.activity ?? mySeatZone ?? 'Chỗ ngồi'}
              </span>
              {seatedCount > 0 && (
                <span className="font-mono text-[11px] text-white/65">{seatedCount}/8</span>
              )}
              {(myPresence?.seatId || myPresence?.activity) && (
                <span
                  aria-hidden="true"
                  style={{
                    backgroundColor: 'var(--vibe-accent, #34d399)',
                    boxShadow: '0 0 6px rgba(var(--vibe-accent-rgb, 52, 211, 153), 0.7)',
                  }}
                  className="h-1.5 w-1.5 rounded-full transition-colors duration-700"
                />
              )}
            </button>
          </Tooltip>

          <Tooltip side="bottom" content="Thành viên & kiểm duyệt">
            <button
              type="button"
              onClick={() => setMembersOpen(true)}
              aria-label="Danh sách thành viên"
              className="liquid-glass-pill inline-flex h-9 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-full px-2 sm:px-2.5 text-xs text-white/85 hover:text-white cursor-pointer"
            >
              <Users className="h-3.5 w-3.5 text-white/70" />
              <span className="font-mono">{activeParticipants.length}</span>
            </button>
          </Tooltip>

          {/* Desktop / Tablet Individual Action Icons (>= sm) */}
          <div className="hidden sm:flex items-center gap-1.5">
            <Tooltip
              side="bottom"
              content={copied ? 'Đã sao chép link phòng!' : 'Sao chép link mời bạn bè'}
            >
              <Button
                variant="ghost"
                size="icon"
                onClick={handleCopyInvite}
                aria-label="Sao chép link phòng"
                className="h-8 w-8 text-white/70 hover:text-white hover:bg-white/10"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-success" />
                ) : (
                  <Share2 className="h-4 w-4" />
                )}
              </Button>
            </Tooltip>

            <Tooltip side="bottom" content="Báo cáo phòng">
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
                className="h-8 w-8 text-white/60 hover:text-danger hover:bg-white/10"
              >
                <Flag className="h-4 w-4" />
              </Button>
            </Tooltip>

            {zenMode && (
              <Tooltip side="bottom" align="end" content="Thoát Focus Mode (Esc)">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setZenMode(false)}
                  aria-label="Thoát Focus Mode"
                  className="h-8 w-8 text-primary-hover hover:bg-white/10"
                >
                  <Minimize2 className="h-4 w-4" />
                </Button>
              </Tooltip>
            )}

            <Tooltip side="bottom" align="end" content="Rời phòng">
              <Button
                variant="ghost"
                size="icon"
                onClick={handleLeaveRoom}
                aria-label="Rời phòng"
                className="h-8 w-8 text-white/60 hover:text-danger hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </Tooltip>
          </div>

          {/* Mobile Overflow Action Menu (< sm) */}
          <div ref={mobileMoreRef} className="relative sm:hidden">
            <button
              type="button"
              onClick={() => setMobileMoreOpen((v) => !v)}
              aria-label="Mở menu thao tác phòng"
              aria-expanded={mobileMoreOpen}
              className="liquid-glass-pill inline-flex h-9 w-9 items-center justify-center rounded-full text-white/85 hover:text-white cursor-pointer"
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            {mobileMoreOpen && (
              <div className="liquid-glass-popover absolute right-0 top-full z-50 mt-2 w-56 rounded-2xl p-1.5">
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-2 text-[11px] text-white/55">
                  <span className="font-mono">#{activeRoom.roomCode}</span>
                  {activeRoom.isPrivate && activeRoom.inviteCode ? (
                    <span className="font-mono text-accent-hover">Mã: {activeRoom.inviteCode}</span>
                  ) : (
                    <span>{activeRoom.genreTag}</span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    handleCopyInvite();
                    setMobileMoreOpen(false);
                  }}
                  className="mt-1 flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/85 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-success shrink-0" />
                  ) : (
                    <Share2 className="h-4 w-4 text-white/70 shrink-0" />
                  )}
                  <span>{copied ? 'Đã sao chép link phòng!' : 'Sao chép link mời'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    setReportTarget({
                      targetType: 'ROOM',
                      targetId: activeRoom.id,
                      targetLabel: `${activeRoom.title} (#${activeRoom.roomCode})`,
                    });
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/80 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
                >
                  <Flag className="h-4 w-4 text-white/65 shrink-0" />
                  <span>Báo cáo phòng</span>
                </button>

                <div className="my-1 h-px bg-white/[0.07]" />

                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    handleLeaveRoom();
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-danger hover:bg-danger/15 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span>Rời phòng</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Transient Socket Error Notice */}
      {toastError && (
        <div
          role="alert"
          className="mx-auto mt-3 flex max-w-xl items-center justify-between gap-3 rounded-full border border-danger/40 bg-danger/20 backdrop-blur-xl px-4 py-1.5 text-xs text-white"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 text-danger shrink-0" />
            <span>{toastError}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastError(null)}
            className="text-[11px] text-white/75 hover:text-white cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Centered Immersive Media Stage + Reactions (dvh-balanced so Mood Dock never clips) */}
      <div className="relative flex flex-1 min-h-0 flex-col items-center justify-center px-2.5 pt-1.5 pb-2.5 sm:px-6 sm:pt-3 sm:pb-4 gap-2 sm:gap-2.5">
        <MediaStage
          currentTrack={currentTrack}
          resolvedArtworkUrl={resolvedArtworkUrl}
          playbackState={playbackState}
          isHost={activeIsHost}
          zenMode={zenMode}
          lyricsOpen={focusLyricsOpen}
          lyricsPickerOpen={isLyricsPickerOpen}
          cinemaGlassActive={isCinemaGlassActive}
          isPipSupported={isPipSupported}
          isPipOpen={isPipOpen}
          onToggleZenMode={() => setZenMode((v) => !v)}
          onToggleLyrics={() => setFocusLyricsOpen((v) => !v)}
          onOpenLyricsPicker={handleOpenLyricsPicker}
          onLyricsPickerOpenChange={handleLyricsPickerOpenChange}
          onToggleCinemaGlass={handleToggleCinemaGlass}
          onTogglePip={() => void toggleCompanion()}
          onDisplayModeChange={handleStageDisplayModeChange}
          onHostSync={handleHostSync}
          onSkip={handleSkipTrack}
          onTrackEnded={handleTrackEnded}
          onResync={handleResync}
          onTrackError={handleTrackError}
        />

        {/* Ethereal Sine-Wave Floating Mood Reactions */}
        <FloatingReactionsOverlay reactions={floatingReactions} />

        {/* Luminous Mood Dock — Safe bottom clearance on all laptop screens */}
        <div className="relative z-20 shrink-0 pb-0.5">
          <ReactionBar onReact={handleReact} />
        </div>
      </div>
    </div>
  );

  const collaborationPanel = (
    <Tabs
      value={rightTab}
      onValueChange={(v) => setRightTab(v as 'queue' | 'chat')}
      className="h-full min-w-0"
    >
      <div className="border-b border-white/[0.08] p-3">
        <TabsList className="w-full bg-white/[0.05] border-white/[0.09] backdrop-blur-xl">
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

  const isVideoStageActive =
    stageDisplayMode === 'video' &&
    Boolean(currentTrack && currentTrack.sourceType !== 'SOUNDCLOUD');

  return (
    <>
      <RoomLayout
        style={buildAccentCssVariables(artworkAccent)}
        backdrop={
          <AmbientBackdrop
            thumbnailUrl={resolvedArtworkUrl}
            isPlaying={isPlayingVisual}
            subtle={isVideoStageActive}
            seamlessBleed={zenMode}
            pausedForCinema={isCinemaGlassActive && isPlayingVisual}
          />
        }
        mainStage={mainStage}
        collaborationPanel={collaborationPanel}
        zenMode={zenMode}
        onExitZenMode={() => setZenMode(false)}
        onOpenCreateRoom={() => setCreateOpen(true)}
      />

      <CreateRoomModal open={createOpen} onOpenChange={setCreateOpen} />

      {/* Always-on-Top Ambient Desk Companion via Document Picture-in-Picture Portal */}
      {pipContainer &&
        createPortal(
          <DeskCompanionWidget
            roomTitle={activeRoom.title}
            participantCount={activeParticipants.length}
            currentTrack={currentTrack}
            artworkUrl={resolvedArtworkUrl}
            isPlaying={isPlayingVisual}
            isHost={activeIsHost}
            pomodoroState={pomodoroState}
            mySeatZone={mySeatZone}
            myActivity={myPresence?.activity ?? null}
            myActivityIcon={myPresence?.activityIcon ?? null}
            onTogglePlay={handleCompanionTogglePlay}
            onSkip={handleSkipTrack}
            onSeek={(sec) => usePlayerClockStore.getState().seekHandler?.(sec)}
            onUpdateActivity={handleUpdateActivity}
            onReact={handleReact}
            onFocusMainTab={() => window.focus()}
          />,
          pipContainer,
        )}

      {/* Refractive Architectural Lounge — Spatial Seat Map & Custom Vibe Composer */}
      <Dialog open={seatMapOpen} onOpenChange={setSeatMapOpen} className="max-w-4xl">
        <DialogContent
          onClose={() => setSeatMapOpen(false)}
          className="relative overflow-hidden rounded-[24px] border-white/[0.11] bg-[#0a0a0f]/85 backdrop-blur-3xl p-5 sm:p-6 max-h-[90vh] overflow-y-auto shadow-[0_28px_80px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.18)]"
        >
          {/* Subtle Ambient Rain-Blue (Left) & Ember-Warmth (Right) Edge Glows */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-20 top-12 h-56 w-56 rounded-full bg-sky-500/[0.11] blur-[75px]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 bottom-10 h-56 w-56 rounded-full bg-orange-500/[0.1] blur-[75px]"
          />

          <DialogHeader className="relative z-10">
            <DialogTitle className="flex items-center gap-2 text-white">
              <Armchair className="h-5 w-5 text-white/80" />
              Không gian chỗ ngồi &amp; Trạng thái Vibe
            </DialogTitle>
            <DialogDescription className="text-white/50">
              Chia sẻ dòng trạng thái tùy ý của bạn và chọn góc ngồi để định vị âm thanh nền 3D theo
              tai trái/phải.
            </DialogDescription>
          </DialogHeader>

          <div className="relative z-10">
            <SeatMapPanel
              presences={presences}
              currentUserId={currentUser?.id}
              onSelectSeat={handleSelectSeat}
              onUpdateActivity={handleUpdateActivity}
            />
          </div>
        </DialogContent>
      </Dialog>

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
              const memberPresence = presences.find((pr) => pr.userId === p.userId);
              const seatZone = getSeatZoneLabel(memberPresence?.seatId);
              const customActivity = memberPresence?.activity ?? null;
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5"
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
                      {(seatZone || customActivity) && (
                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-white/50">
                          {customActivity && (
                            <span className="inline-flex items-center gap-1 truncate text-white/70">
                              <ActivityIconGlyph
                                icon={memberPresence?.activityIcon}
                                className="h-3 w-3 shrink-0 text-white/60"
                              />
                              <span className="truncate italic">{customActivity}</span>
                            </span>
                          )}
                          {customActivity && seatZone && (
                            <span className="text-white/30">·</span>
                          )}
                          {seatZone && <span className="shrink-0">{seatZone}</span>}
                        </p>
                      )}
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
