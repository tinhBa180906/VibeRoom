import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Disc3,
  Heart,
  Pause,
  Play,
  SkipForward,
  Timer,
} from 'lucide-react';
import { usePlayerClockStore, useSyncedLyrics } from '@/hooks/useSyncedLyrics';
import { cn } from '@/lib/utils';
import { ReactionType } from '@/services/socket';
import {
  ActivityStatus,
  getActivityBadgeMeta,
  PomodoroState,
  RealtimeQueueItem,
} from '@/stores/roomStore';

export interface DeskCompanionWidgetProps {
  roomTitle: string;
  participantCount: number;
  currentTrack: RealtimeQueueItem | null;
  artworkUrl: string | null;
  isPlaying: boolean;
  isHost: boolean;
  pomodoroState: PomodoroState;
  mySeatZone: string | null;
  myActivity: ActivityStatus | null;
  onTogglePlay: () => void;
  onSkip: () => void;
  onSelectActivity: (activity: ActivityStatus | null) => void;
  onReact: (reaction: ReactionType) => void;
  onFocusMainTab: () => void;
}

const QUICK_COMPANION_ACTIVITIES: Array<{
  value: ActivityStatus;
  emoji: string;
  title: string;
}> = [
  { value: 'CODING', emoji: '💻', title: 'Đang code' },
  { value: 'STUDYING', emoji: '📖', title: 'Học bài' },
  { value: 'CHILLING', emoji: '🎧', title: 'Thư giãn' },
  { value: 'BREAK', emoji: '☕', title: 'Nghỉ tay' },
];

function computePomodoroDisplay(state: PomodoroState, nowMs: number): string | null {
  if (state.status !== 'RUNNING') return null;
  const elapsed = Math.floor((nowMs - state.serverTimestamp) / 1000);
  const left = Math.max(0, state.remainingSec - Math.max(0, elapsed));
  const m = String(Math.floor(left / 60)).padStart(2, '0');
  const s = String(left % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function DeskCompanionWidget({
  roomTitle,
  participantCount,
  currentTrack,
  artworkUrl,
  isPlaying,
  isHost,
  pomodoroState,
  mySeatZone,
  myActivity,
  onTogglePlay,
  onSkip,
  onSelectActivity,
  onReact,
  onFocusMainTab,
}: DeskCompanionWidgetProps) {
  const { currentTime, duration } = usePlayerClockStore();
  const effectiveDuration = duration > 0 ? duration : (currentTrack?.durationSec ?? 0);

  const { currentLyricText, nextLyricText } = useSyncedLyrics(
    currentTrack,
    currentTime,
    effectiveDuration,
  );

  const [failedMaxResUrl, setFailedMaxResUrl] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [heartPulse, setHeartPulse] = useState(false);

  useEffect(() => {
    if (pomodoroState.status !== 'RUNNING') return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pomodoroState.status]);

  const safeArtwork =
    artworkUrl && failedMaxResUrl === artworkUrl
      ? artworkUrl.replace('/maxresdefault.jpg', '/hqdefault.jpg')
      : artworkUrl;

  const markArtworkFallback = () => {
    if (artworkUrl && failedMaxResUrl !== artworkUrl) {
      setFailedMaxResUrl(artworkUrl);
    }
  };

  const pomodoroLabel = computePomodoroDisplay(pomodoroState, nowMs);
  const progressPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;

  const activityMeta = getActivityBadgeMeta(myActivity);
  const fallbackPresenceText = mySeatZone
    ? `Đang ngồi tại ${mySeatZone}${activityMeta ? ` • ${activityMeta.label}` : ''}`
    : activityMeta
      ? `${activityMeta.emoji} ${activityMeta.label} cùng ${participantCount} bạn trong phòng`
      : `Không gian ${roomTitle}`;

  const handleQuickHeart = () => {
    onReact('HEART');
    setHeartPulse(true);
    setTimeout(() => setHeartPulse(false), 450);
  };

  return (
    <div className="relative flex h-screen w-screen flex-col justify-between overflow-hidden bg-[#09090d] p-3 text-white ring-1 ring-inset ring-white/15">
      {/* Mini Ambient Glow Backdrop */}
      {safeArtwork && (
        <img
          src={safeArtwork}
          alt=""
          aria-hidden="true"
          onLoad={(e) => {
            if (
              e.currentTarget.naturalWidth <= 120 &&
              artworkUrl?.includes('/maxresdefault.jpg')
            ) {
              markArtworkFallback();
            }
          }}
          onError={markArtworkFallback}
          className={cn(
            'pointer-events-none select-none absolute -inset-6 h-[calc(100%+3rem)] w-[calc(100%+3rem)] object-cover blur-[40px] saturate-150 transition-opacity duration-700',
            isPlaying ? 'opacity-55' : 'opacity-35',
          )}
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#08090f]/45 via-[#08090f]/60 to-[#08090f]/85" />

      {/* Top Row: Mini Cover + Track/Room + Online/Pomodoro/Focus-Tab */}
      <div className="relative z-10 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/[0.07] ring-1 ring-white/15 shadow-lg">
            {safeArtwork ? (
              <img
                src={safeArtwork}
                alt={currentTrack?.trackTitle ?? roomTitle}
                onLoad={(e) => {
                  if (
                    e.currentTarget.naturalWidth <= 120 &&
                    artworkUrl?.includes('/maxresdefault.jpg')
                  ) {
                    markArtworkFallback();
                  }
                }}
                onError={markArtworkFallback}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Disc3 className={cn('h-5 w-5 text-white/70', isPlaying && 'animate-spin')} />
              </div>
            )}
          </div>

          <div className="min-w-0">
            <p className="truncate text-xs font-semibold tracking-tight text-white">
              {currentTrack?.trackTitle ?? 'Chưa có bài đang phát'}
            </p>
            <p className="truncate text-[10px] text-white/55">{roomTitle}</p>
          </div>
        </div>

        {/* Right Badges & Return to Opener */}
        <div className="flex items-center gap-1 shrink-0">
          {pomodoroLabel && (
            <span
              title={pomodoroState.phase === 'FOCUS' ? 'Phiên Focus đang chạy' : 'Giờ nghỉ ngắn'}
              className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-black/45 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-200 backdrop-blur-md"
            >
              <Timer className="h-2.5 w-2.5 text-amber-300" />
              {pomodoroLabel}
            </span>
          )}

          <span
            title={`${participantCount} thành viên đang trong phòng`}
            className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-black/45 px-2 py-0.5 font-mono text-[10px] text-white/85 backdrop-blur-md"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {participantCount}
          </span>

          <button
            type="button"
            onClick={onFocusMainTab}
            title="Quay lại tab VibeRoom chính"
            aria-label="Quay lại tab chính"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-white/12 bg-white/[0.07] text-white/75 hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Middle Zone: Live Synced Lyric Strip */}
      <div className="relative z-10 my-auto flex flex-col justify-center py-1 min-h-[48px]">
        {currentLyricText ? (
          <div className="space-y-0.5">
            <p
              key={currentLyricText}
              className="line-clamp-1 text-[13px] font-semibold leading-snug text-white drop-shadow-[0_1px_10px_rgba(255,255,255,0.25)] transition-all duration-300"
            >
              {currentLyricText}
            </p>
            {nextLyricText && (
              <p className="line-clamp-1 text-[11px] leading-snug text-white/40 transition-opacity duration-300">
                {nextLyricText}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-0.5">
            <p className="line-clamp-1 text-xs font-medium text-white/75">{fallbackPresenceText}</p>
            <p className="line-clamp-1 text-[10px] text-white/40">
              {currentTrack ? 'Đang phát đồng bộ thời gian thực' : 'Thêm nhạc tại phòng chính để bắt đầu'}
            </p>
          </div>
        )}
      </div>

      {/* Bottom Row: Playback Controls (Left) + Quick Activity & Reaction (Right) */}
      <div className="relative z-10 space-y-2">
        {/* Ultra-thin Progress Hairline */}
        <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/12">
          <div
            className="h-full rounded-full bg-white/85 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          {/* Playback Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!isHost || !currentTrack}
              onClick={onTogglePlay}
              title={
                isHost
                  ? isPlaying
                    ? 'Tạm dừng'
                    : 'Phát nhạc'
                  : 'Chỉ Chủ phòng mới điều khiển nhạc'
              }
              aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-zinc-950 shadow transition-transform hover:scale-105 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5 ml-0.5" />
              )}
            </button>

            <button
              type="button"
              disabled={!isHost || !currentTrack}
              onClick={onSkip}
              title={isHost ? 'Chuyển bài tiếp theo' : 'Chỉ Chủ phòng mới chuyển bài'}
              aria-label="Bài tiếp theo"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.07] text-white/80 hover:bg-white/15 hover:text-white disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Quick Activity Switcher + Instant Reaction */}
          <div className="flex items-center gap-1">
            <div className="flex items-center gap-0.5 rounded-full border border-white/10 bg-black/35 p-0.5 backdrop-blur-md">
              {QUICK_COMPANION_ACTIVITIES.map((act) => {
                const active = myActivity === act.value;
                return (
                  <button
                    key={act.value}
                    type="button"
                    onClick={() => onSelectActivity(active ? null : act.value)}
                    title={active ? `Tắt trạng thái: ${act.title}` : act.title}
                    aria-label={act.title}
                    className={cn(
                      'flex h-6 w-6 items-center justify-center rounded-full text-xs transition-all cursor-pointer',
                      active
                        ? 'bg-white text-zinc-950 shadow-sm scale-105'
                        : 'opacity-65 hover:opacity-100 hover:bg-white/10',
                    )}
                  >
                    <span>{act.emoji}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleQuickHeart}
              title="Thả tim vào phòng nghe"
              aria-label="Thả tim vào phòng"
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-white/[0.07] text-rose-300 transition-all hover:bg-rose-500/20 hover:border-rose-300/40 cursor-pointer',
                heartPulse && 'scale-125 bg-rose-500/30',
              )}
            >
              <Heart className={cn('h-3.5 w-3.5', heartPulse && 'fill-rose-300')} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
