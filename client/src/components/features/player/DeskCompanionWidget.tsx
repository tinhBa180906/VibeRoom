import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Code2,
  Coffee,
  Disc3,
  Headphones,
  Heart,
  MapPin,
  Pause,
  Play,
  SkipForward,
  Sparkles,
  Timer,
} from 'lucide-react';
import { ActivityIconGlyph } from '@/components/features/room/ActivityIconGlyph';
import { Tooltip } from '@/components/ui';
import { usePlayerClockStore, useSyncedLyrics } from '@/hooks/useSyncedLyrics';
import { cn } from '@/lib/utils';
import { ReactionType } from '@/services/socket';
import {
  ActivityIcon,
  PomodoroState,
  RealtimeQueueItem,
} from '@/stores/roomStore';
import { getArtworkCandidates, isYouTubeHqFallbackUrl } from '@/utils/artwork';

export interface DeskCompanionWidgetProps {
  roomTitle: string;
  participantCount: number;
  currentTrack: RealtimeQueueItem | null;
  artworkUrl: string | null;
  isPlaying: boolean;
  isHost: boolean;
  pomodoroState: PomodoroState;
  mySeatZone: string | null;
  myActivity: string | null;
  myActivityIcon: ActivityIcon | null;
  onTogglePlay: () => void;
  onSkip: () => void;
  onSeek?: (timeSec: number) => void;
  onUpdateActivity: (activity: string | null, activityIcon?: ActivityIcon | null) => void;
  onReact: (reaction: ReactionType) => void;
  onFocusMainTab: () => void;
}

const MINI_WAVE_BAR_COUNT = 38;

const ACTIVITY_DOCK_PRESETS: Array<{
  label: string;
  icon: ActivityIcon;
  Icon: typeof Code2;
}> = [
  { label: 'Đang code', icon: 'code', Icon: Code2 },
  { label: 'Học bài', icon: 'book', Icon: BookOpen },
  { label: 'Thư giãn', icon: 'headphones', Icon: Headphones },
  { label: 'Nghỉ tay', icon: 'coffee', Icon: Coffee },
];

const LYRIC_STRIP_MASK_STYLE: React.CSSProperties = {
  maskImage: 'linear-gradient(to right, black 0%, black 92%, transparent 100%)',
  WebkitMaskImage: 'linear-gradient(to right, black 0%, black 92%, transparent 100%)',
};

function formatMiniTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function hashTrackSeed(input: string): number {
  let h = 2166136261;
  const str = input || 'viberoom-ambient-console';
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

function generateMiniAcousticWave(seed: string, count: number): number[] {
  if (!seed) {
    return Array.from({ length: count }, (_, idx) => {
      const t = idx / (count - 1);
      return Number((0.24 + 0.14 * Math.sin(t * Math.PI * 3)).toFixed(3));
    });
  }

  let state = hashTrackSeed(seed);
  const nextRand = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 10000) / 10000;
  };

  const phaseA = nextRand() * Math.PI * 2;
  const phaseB = nextRand() * Math.PI * 2;
  const phaseC = nextRand() * Math.PI * 2;
  const freqA = 2.5 + nextRand() * 2.0;
  const freqB = 6.0 + nextRand() * 4.0;
  const freqC = 13.0 + nextRand() * 6.0;

  return Array.from({ length: count }, (_, idx) => {
    const t = idx / (count - 1);
    const envelope = 0.34 + 0.66 * Math.pow(Math.sin(Math.PI * t), 0.45);
    const wave =
      0.52 +
      0.22 * Math.sin(t * Math.PI * freqA + phaseA) +
      0.16 * Math.sin(t * Math.PI * freqB + phaseB) +
      0.1 * Math.cos(t * Math.PI * freqC + phaseC);
    const transient = 0.72 + nextRand() * 0.46;
    const raw = envelope * wave * transient;
    return Number(Math.min(1, Math.max(0.22, raw)).toFixed(3));
  });
}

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
  myActivityIcon,
  onTogglePlay,
  onSkip,
  onSeek,
  onUpdateActivity,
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

  const waveRef = useRef<HTMLDivElement | null>(null);
  const [fallbackTrackUrl, setFallbackTrackUrl] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [heartPulse, setHeartPulse] = useState(false);
  const [hoverWaveIdx, setHoverWaveIdx] = useState<number>(-1);

  useEffect(() => {
    if (pomodoroState.status !== 'RUNNING') return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pomodoroState.status]);

  const currentTrackUrl = currentTrack?.trackUrl ?? null;
  const artworkCandidates = getArtworkCandidates(
    currentTrackUrl,
    artworkUrl ?? currentTrack?.thumbnailUrl,
    currentTrack?.sourceType,
  );
  const hasSwitchedToFallback = Boolean(
    currentTrackUrl && fallbackTrackUrl === currentTrackUrl && artworkCandidates.fallback,
  );
  const safeArtwork = hasSwitchedToFallback
    ? artworkCandidates.fallback
    : artworkCandidates.primary;
  const isUsingHqFallback = hasSwitchedToFallback || isYouTubeHqFallbackUrl(safeArtwork);

  const markArtworkFallback = () => {
    if (
      currentTrackUrl &&
      artworkCandidates.fallback &&
      fallbackTrackUrl !== currentTrackUrl
    ) {
      setFallbackTrackUrl(currentTrackUrl);
    }
  };

  const handleCompanionArtworkLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (
      !hasSwitchedToFallback &&
      e.currentTarget.naturalWidth <= 120 &&
      safeArtwork?.includes('/maxresdefault.jpg')
    ) {
      markArtworkFallback();
    }
  };

  const waveSeed = currentTrack ? `${currentTrack.trackUrl}::${currentTrack.trackTitle}` : '';
  const waveBars = useMemo(
    () => generateMiniAcousticWave(waveSeed, MINI_WAVE_BAR_COUNT),
    [waveSeed],
  );

  const canScrubMiniWave = Boolean(isHost && onSeek && currentTrack && effectiveDuration > 0);
  const progressRatio =
    effectiveDuration > 0 ? Math.min(1, Math.max(0, currentTime / effectiveDuration)) : 0;
  const activeBarIdx =
    effectiveDuration > 0
      ? Math.min(
          MINI_WAVE_BAR_COUNT - 1,
          Math.max(0, Math.floor(progressRatio * MINI_WAVE_BAR_COUNT)),
        )
      : -1;

  const pomodoroLabel = computePomodoroDisplay(pomodoroState, nowMs);

  const handleMiniWaveClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canScrubMiniWave || !onSeek) return;
    const el = waveRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * effectiveDuration);
  };

  const handleMiniWaveMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canScrubMiniWave) return;
    const el = waveRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHoverWaveIdx(
      Math.min(MINI_WAVE_BAR_COUNT - 1, Math.max(0, Math.floor(ratio * MINI_WAVE_BAR_COUNT))),
    );
  };

  const handleQuickHeart = () => {
    onReact('HEART');
    setHeartPulse(true);
    setTimeout(() => setHeartPulse(false), 350);
  };

  return (
    <div
      className={cn(
        'relative flex h-screen w-screen flex-col justify-between overflow-hidden bg-[#08080c] px-3.5 py-3 text-white',
        'ring-1 ring-inset ring-white/[0.12]',
        'before:pointer-events-none before:absolute before:inset-x-6 before:top-0 before:z-30 before:h-px before:bg-gradient-to-r before:from-transparent before:via-white/25 before:to-transparent',
      )}
    >
      {/* Multi-Layer Luminous Ambient Backdrop */}
      {safeArtwork && (
        <>
          <img
            src={safeArtwork}
            alt=""
            aria-hidden="true"
            onLoad={handleCompanionArtworkLoad}
            onError={markArtworkFallback}
            className={cn(
              'pointer-events-none select-none absolute -inset-[20%] h-[140%] w-[140%] scale-125 object-cover blur-[55px] saturate-[1.85] transition-opacity duration-700',
              isPlaying ? 'opacity-60' : 'opacity-38',
            )}
          />
          <img
            src={safeArtwork}
            alt=""
            aria-hidden="true"
            className="pointer-events-none select-none absolute -bottom-12 -right-10 h-44 w-48 rounded-full object-cover blur-[48px] opacity-35 saturate-[1.9]"
          />
        </>
      )}
      {!safeArtwork && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 -right-8 h-40 w-48 rounded-full bg-indigo-500/20 blur-[50px] opacity-35"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-black/45 to-black/75"
      />

      {/* Row 1 — Header: Spinning Mini Vinyl + Track/Room + Frosted Status Capsule */}
      <div className="relative z-10 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Spinning Mini Vinyl Disc */}
          <div
            style={{ animationPlayState: isPlaying ? 'running' : 'paused' }}
            className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-zinc-900 ring-1 ring-white/25 shadow-[0_6px_20px_rgba(0,0,0,0.55)] animate-vinyl-spin"
          >
            {safeArtwork ? (
              <img
                src={safeArtwork}
                alt={currentTrack?.trackTitle ?? roomTitle}
                onLoad={handleCompanionArtworkLoad}
                onError={markArtworkFallback}
                className={cn(
                  'h-full w-full object-cover',
                  isUsingHqFallback && 'scale-[1.35]',
                )}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-white/12 to-black/70">
                <Disc3 className="h-5 w-5 text-white/60" />
              </div>
            )}

            {/* Vinyl Groove Sheen & Center Spindle Hole */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle,transparent_26%,rgba(0,0,0,0.28)_66%,rgba(255,255,255,0.16)_100%)]"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#0a0a0f] ring-1 ring-white/30"
            />
          </div>

          {/* Track Title & Room Subtitle */}
          <div className="min-w-0">
            <p className="truncate text-[13.5px] font-semibold tracking-tight text-white">
              {currentTrack?.trackTitle ?? 'Chưa có bài đang phát'}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/55 min-w-0">
              {isPlaying && (
                <span className="inline-flex h-2.5 items-end gap-[1.5px] shrink-0" aria-hidden="true">
                  <span className="h-2 w-[1.5px] rounded-full bg-white/80 animate-eq-bar" />
                  <span
                    style={{ animationDelay: '0.18s' }}
                    className="h-2.5 w-[1.5px] rounded-full bg-white/80 animate-eq-bar"
                  />
                  <span
                    style={{ animationDelay: '0.35s' }}
                    className="h-1.5 w-[1.5px] rounded-full bg-white/80 animate-eq-bar"
                  />
                </span>
              )}
              <span className="truncate">{roomTitle}</span>
            </div>
          </div>
        </div>

        {/* Right Frosted Status Capsule + Return Button */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.06] px-2.5 py-1 backdrop-blur-md">
            {pomodoroLabel && (
              <>
                <Tooltip
                  side="bottom"
                  content={
                    pomodoroState.phase === 'FOCUS' ? 'Phiên Focus đang chạy' : 'Giờ nghỉ ngắn'
                  }
                >
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[10px] font-medium text-white/90">
                    <Timer className="h-2.5 w-2.5 text-white/70" />
                    {pomodoroLabel}
                  </span>
                </Tooltip>
                <span aria-hidden="true" className="h-2.5 w-px bg-white/15" />
              </>
            )}

            <Tooltip
              side="bottom"
              content={`${participantCount} thành viên đang trong phòng`}
            >
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[10px] font-medium text-white/85">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
                {participantCount}
              </span>
            </Tooltip>
          </div>

          <Tooltip side="bottom" align="end" content="Quay lại tab VibeRoom chính">
            <button
              type="button"
              onClick={onFocusMainTab}
              aria-label="Quay lại tab chính"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.06] text-white/75 transition-colors hover:bg-white/[0.14] hover:text-white cursor-pointer"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Row 2 — Cinema Lyric Strip (with Custom Vibe Fallback) */}
      <div
        style={LYRIC_STRIP_MASK_STYLE}
        className="relative z-10 flex flex-col justify-center min-h-[46px] pr-2"
      >
        {currentLyricText ? (
          <div>
            <p
              key={currentLyricText}
              className="animate-lyric-rise line-clamp-1 text-[14.5px] font-semibold leading-snug text-white drop-shadow-[0_2px_12px_rgba(255,255,255,0.28)]"
            >
              {currentLyricText}
            </p>
            {nextLyricText && (
              <p className="mt-0.5 line-clamp-1 text-[11.5px] leading-snug text-white/42 transition-opacity duration-300">
                {nextLyricText}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-0.5">
            <p className="flex items-center gap-1.5 line-clamp-1 text-xs font-medium text-white/80">
              {myActivity ? (
                <>
                  <ActivityIconGlyph
                    icon={myActivityIcon}
                    className="h-3.5 w-3.5 shrink-0 text-white/70"
                  />
                  <span className="truncate">
                    {myActivity}
                    {mySeatZone ? ` · ${mySeatZone}` : ''}
                  </span>
                </>
              ) : mySeatZone ? (
                <>
                  <MapPin className="h-3 w-3 shrink-0 text-white/60" />
                  <span className="truncate">Đang ngồi tại {mySeatZone}</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3 w-3 shrink-0 text-white/55" />
                  <span className="truncate">Không gian {roomTitle}</span>
                </>
              )}
            </p>
            <p className="line-clamp-1 text-[10.5px] text-white/40">
              {currentTrack
                ? 'Đang phát đồng bộ thời gian thực'
                : 'Thêm bài hát tại phòng chính để bắt đầu'}
            </p>
          </div>
        )}
      </div>

      {/* Row 3 — 38-Bar Mini Acoustic Waveform */}
      <div className="relative z-10 flex items-center gap-2.5">
        <span className="w-8 text-right font-mono tabular-nums text-[10px] text-white/45 shrink-0">
          {formatMiniTime(currentTime)}
        </span>

        <div
          ref={waveRef}
          onClick={handleMiniWaveClick}
          onMouseMove={handleMiniWaveMove}
          onMouseLeave={() => setHoverWaveIdx(-1)}
          title={canScrubMiniWave ? 'Chạm để tua nhanh bài hát' : undefined}
          className={cn(
            'flex h-[14px] flex-1 items-center justify-between gap-[2px]',
            canScrubMiniWave ? 'cursor-pointer' : 'cursor-default',
          )}
        >
          {waveBars.map((amp, idx) => {
            const isPlayhead = effectiveDuration > 0 && idx === activeBarIdx;
            const isPlayed = effectiveDuration > 0 && idx < activeBarIdx;
            const isPreview =
              canScrubMiniWave &&
              hoverWaveIdx > activeBarIdx &&
              idx > activeBarIdx &&
              idx <= hoverWaveIdx;
            const heightPct = Math.min(100, Math.max(22, Math.round(amp * 100)));

            return (
              <span
                key={idx}
                style={{ height: `${heightPct}%` }}
                className={cn(
                  'w-[2px] rounded-full transition-[height,background-color,box-shadow] duration-150',
                  isPlayhead && [
                    'bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)]',
                    isPlaying && 'animate-playhead-pulse',
                  ],
                  !isPlayhead &&
                    isPlayed &&
                    'bg-white/90 shadow-[0_0_6px_rgba(255,255,255,0.45)]',
                  !isPlayhead && !isPlayed && isPreview && 'bg-white/45',
                  !isPlayhead && !isPlayed && !isPreview && 'bg-white/[0.16]',
                )}
              />
            );
          })}
        </div>

        <span className="w-8 font-mono tabular-nums text-[10px] text-white/45 shrink-0">
          {formatMiniTime(effectiveDuration)}
        </span>
      </div>

      {/* Row 4 — Refractive Glass Control Footer */}
      <div className="relative z-10 flex items-center justify-between gap-2 pt-0.5">
        {/* Left: Mini Luminous Orb Play/Pause & Frosted Skip */}
        <div className="flex items-center gap-1.5">
          <Tooltip
            side="top"
            align="start"
            content={
              isHost
                ? isPlaying
                  ? 'Tạm dừng'
                  : 'Phát nhạc'
                : 'Chỉ Chủ phòng mới điều khiển nhạc'
            }
          >
            <span>
              <button
                type="button"
                disabled={!isHost || !currentTrack}
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-full bg-white text-zinc-950 shadow-[0_0_18px_rgba(255,255,255,0.32)] transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100',
                  isPlaying && 'ring-2 ring-white/20',
                )}
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5 fill-zinc-950" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-zinc-950 ml-0.5" />
                )}
              </button>
            </span>
          </Tooltip>

          <Tooltip
            side="top"
            content={isHost ? 'Chuyển bài tiếp theo' : 'Chỉ Chủ phòng mới chuyển bài'}
          >
            <span>
              <button
                type="button"
                disabled={!isHost || !currentTrack}
                onClick={onSkip}
                aria-label="Bài tiếp theo"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.06] text-white/80 transition-all duration-200 hover:bg-white/[0.14] hover:text-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
            </span>
          </Tooltip>
        </div>

        {/* Right: Monochrome Lucide Quick-Preset Dock + Tactile Glass Heart */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 rounded-full border border-white/[0.09] bg-white/[0.05] p-1 backdrop-blur-md">
            {ACTIVITY_DOCK_PRESETS.map(({ label, icon, Icon }) => {
              const isExactPreset = myActivity === label;
              return (
                <Tooltip
                  key={label}
                  side="top"
                  content={isExactPreset ? `Tắt trạng thái: ${label}` : label}
                >
                  <button
                    type="button"
                    onClick={() =>
                      isExactPreset ? onUpdateActivity(null, null) : onUpdateActivity(label, icon)
                    }
                    aria-label={label}
                    className={cn(
                      'relative flex h-6 w-6 items-center justify-center rounded-full transition-all duration-200 cursor-pointer',
                      isExactPreset
                        ? 'bg-white/[0.16] text-white'
                        : 'text-white/55 hover:bg-white/[0.08] hover:text-white',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 stroke-[1.75]" />
                    {isExactPreset && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-0.5 left-1/2 h-[3px] w-[3px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_6px_white]"
                      />
                    )}
                  </button>
                </Tooltip>
              );
            })}
          </div>

          <Tooltip side="top" align="end" content="Thả tim vào phòng nghe">
            <button
              type="button"
              onClick={handleQuickHeart}
              aria-label="Thả tim vào phòng"
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.09] bg-white/[0.05] text-white/75 transition-all duration-200 hover:bg-white/[0.14] hover:text-rose-300 active:scale-90 cursor-pointer',
                heartPulse && 'scale-110 border-rose-300/40 bg-rose-500/20 text-rose-300',
              )}
            >
              <Heart
                className={cn(
                  'h-3.5 w-3.5 transition-transform duration-200',
                  heartPulse && 'fill-rose-300 scale-110',
                )}
              />
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}
