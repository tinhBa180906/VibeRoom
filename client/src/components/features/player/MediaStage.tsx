import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import ReactPlayer from 'react-player';
import {
  Bookmark,
  Disc3,
  Headphones,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  SkipForward,
  Sliders,
  Subtitles,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AmbientMixer } from '@/components/features/ambient/AmbientMixer';
import { Badge, Button, Slider, Tooltip } from '@/components/ui';
import { usePlayerClockStore } from '@/hooks/useSyncedLyrics';
import { cn } from '@/lib/utils';
import { getApiErrorCode } from '@/services/api';
import { savedTrackService } from '@/services/savedTrack.service';
import { PlaybackState, RealtimeQueueItem } from '@/stores/roomStore';
import { FocusLyricsPanel } from './FocusLyricsPanel';
import { SoundCloudAudioBridge, SoundCloudBridgeHandle } from './SoundCloudAudioBridge';

export interface MediaStageProps {
  currentTrack: RealtimeQueueItem | null;
  resolvedArtworkUrl: string | null;
  playbackState: PlaybackState;
  isHost: boolean;
  zenMode: boolean;
  lyricsOpen?: boolean;
  isPipSupported?: boolean;
  isPipOpen?: boolean;
  onToggleZenMode: () => void;
  onToggleLyrics?: () => void;
  onTogglePip?: () => void;
  onHostSync: (trackId: string, status: 'PLAYING' | 'PAUSED', position: number) => void;
  onSkip: () => void;
  onResync: () => void;
  onTrackError: (queueItemId: string, errorCode: string | number) => void;
}

const SYNC_DRIFT_THRESHOLD_SEC = 1.5;
const AUTO_SEEK_COOLDOWN_MS = 2000;
const UNVEIL_AFTER_PLAY_MS = 420;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function MediaStage({
  currentTrack,
  resolvedArtworkUrl,
  playbackState,
  isHost,
  zenMode,
  lyricsOpen = true,
  isPipSupported = false,
  isPipOpen = false,
  onToggleZenMode,
  onToggleLyrics,
  onTogglePip,
  onHostSync,
  onSkip,
  onResync,
  onTrackError,
}: MediaStageProps) {
  const queryClient = useQueryClient();
  const ytPlayerRef = useRef<HTMLVideoElement | null>(null);
  const scBridgeRef = useRef<SoundCloudBridgeHandle | null>(null);
  const positionRef = useRef<number>(0);
  const seekDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const veilTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shieldNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHandledSyncTsRef = useRef<number>(0);
  const lastAutoSeekAtRef = useRef<number>(0);

  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(currentTrack?.durationSec ?? 0);
  const [volume, setVolume] = useState(70);
  const [savedTrackIds, setSavedTrackIds] = useState<Set<string>>(() => new Set());
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(isHost);
  const [displayMode, setDisplayMode] = useState<'artwork' | 'video'>('artwork');
  const [ambientOpen, setAmbientOpen] = useState(false);
  const [failedMaxResUrl, setFailedMaxResUrl] = useState<string | null>(null);
  const [unveiledTrackId, setUnveiledTrackId] = useState<string | null>(null);
  const [shieldNotice, setShieldNotice] = useState<string | null>(null);

  const currentTrackId = currentTrack?.id ?? null;
  const isSoundCloud = currentTrack?.sourceType === 'SOUNDCLOUD';
  const isYouTube =
    currentTrack?.sourceType === 'YOUTUBE' ||
    (currentTrack?.sourceType === 'PRESET' && !isSoundCloud);
  const isPlaying = playbackState.status === 'PLAYING' && Boolean(currentTrackId);
  const effectivePlaying = isPlaying && (isHost || audioUnlocked);
  const isTrackSaved = Boolean(currentTrackId && savedTrackIds.has(currentTrackId));

  const safeArtworkUrl =
    resolvedArtworkUrl && failedMaxResUrl === resolvedArtworkUrl
      ? resolvedArtworkUrl.replace('/maxresdefault.jpg', '/hqdefault.jpg')
      : resolvedArtworkUrl;

  useEffect(() => {
    return () => {
      if (seekDebounceRef.current) clearTimeout(seekDebounceRef.current);
      if (veilTimerRef.current) clearTimeout(veilTimerRef.current);
      if (shieldNoticeTimerRef.current) clearTimeout(shieldNoticeTimerRef.current);
      usePlayerClockStore.getState().resetClock();
    };
  }, []);

  // Manage Clean Pause Veil transitions asynchronously without synchronous setState in effect
  useEffect(() => {
    if (veilTimerRef.current) {
      clearTimeout(veilTimerRef.current);
      veilTimerRef.current = null;
    }

    if (!effectivePlaying || !currentTrackId) {
      const resetTimer = setTimeout(() => {
        setUnveiledTrackId(null);
      }, 0);
      return () => clearTimeout(resetTimer);
    }

    // Fallback unveil timer (~750ms) in case player is already playing before video tab opens
    veilTimerRef.current = setTimeout(() => {
      setUnveiledTrackId(currentTrackId);
    }, 750);

    return () => {
      if (veilTimerRef.current) {
        clearTimeout(veilTimerRef.current);
        veilTimerRef.current = null;
      }
    };
  }, [effectivePlaying, currentTrackId]);

  // Drift-compensated sync for Listener (<= 1.5s, with 2000ms cooldown)
  useEffect(() => {
    if (isHost || !currentTrackId) return;
    if (playbackState.serverTimestamp === lastHandledSyncTsRef.current) return;

    const now = Date.now();
    if (now - lastAutoSeekAtRef.current < AUTO_SEEK_COOLDOWN_MS) {
      lastHandledSyncTsRef.current = playbackState.serverTimestamp;
      return;
    }

    const targetPos =
      playbackState.status === 'PLAYING'
        ? playbackState.position + Math.max(0, (now - playbackState.serverTimestamp) / 1000)
        : playbackState.position;

    lastHandledSyncTsRef.current = playbackState.serverTimestamp;

    if (isSoundCloud) {
      if (Math.abs(positionRef.current - targetPos) > SYNC_DRIFT_THRESHOLD_SEC) {
        scBridgeRef.current?.seekTo(targetPos);
        lastAutoSeekAtRef.current = now;
      }
      return;
    }

    const el = ytPlayerRef.current;
    if (!el) return;
    const current = Number.isFinite(el.currentTime) ? el.currentTime : 0;
    if (Math.abs(current - targetPos) > SYNC_DRIFT_THRESHOLD_SEC) {
      el.currentTime = targetPos;
      lastAutoSeekAtRef.current = now;
    }
  }, [
    playbackState.serverTimestamp,
    playbackState.position,
    playbackState.status,
    isHost,
    currentTrackId,
    isSoundCloud,
  ]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!currentTrack) throw new Error('No active track');
      const sourceType = currentTrack.sourceType === 'SOUNDCLOUD' ? 'SOUNDCLOUD' : 'YOUTUBE';
      return savedTrackService.saveTrack({
        sourceType,
        trackUrl: currentTrack.trackUrl,
        trackTitle: currentTrack.trackTitle,
        thumbnailUrl: safeArtworkUrl,
      });
    },
    onSuccess: () => {
      if (currentTrackId) setSavedTrackIds((prev) => new Set(prev).add(currentTrackId));
      setSaveNotice('Đã lưu bài hát');
      void queryClient.invalidateQueries({ queryKey: ['saved-tracks'] });
      setTimeout(() => setSaveNotice(null), 2000);
    },
    onError: (err) => {
      if (getApiErrorCode(err) === 'ALREADY_SAVED' && currentTrackId) {
        setSavedTrackIds((prev) => new Set(prev).add(currentTrackId));
        setSaveNotice('Đã có trong thư viện');
        setTimeout(() => setSaveNotice(null), 2000);
      }
    },
  });

  const handleTogglePlay = () => {
    if (!isHost || !currentTrack) return;
    setAudioUnlocked(true);
    const currentPos = isSoundCloud ? position : (ytPlayerRef.current?.currentTime ?? position);
    const nextStatus = playbackState.status === 'PLAYING' ? 'PAUSED' : 'PLAYING';
    if (nextStatus === 'PAUSED') {
      if (veilTimerRef.current) clearTimeout(veilTimerRef.current);
      setUnveiledTrackId(null);
    }
    onHostSync(currentTrack.id, nextStatus, currentPos);
  };

  const handleStageShieldClick = () => {
    if (!currentTrack) return;
    if (isHost) {
      handleTogglePlay();
      return;
    }
    setShieldNotice('Chỉ Chủ phòng mới có quyền tạm dừng / phát nhạc');
    if (shieldNoticeTimerRef.current) clearTimeout(shieldNoticeTimerRef.current);
    shieldNoticeTimerRef.current = setTimeout(() => setShieldNotice(null), 1800);
  };

  const handleSeek = (nextSec: number) => {
    if (!isHost || !currentTrack) return;
    positionRef.current = nextSec;
    setPosition(nextSec);
    usePlayerClockStore.getState().setProgress(nextSec, duration > 0 ? duration : currentTrack.durationSec);
    if (isSoundCloud) {
      scBridgeRef.current?.seekTo(nextSec);
    } else if (ytPlayerRef.current) {
      ytPlayerRef.current.currentTime = nextSec;
    }

    if (seekDebounceRef.current) clearTimeout(seekDebounceRef.current);
    seekDebounceRef.current = setTimeout(() => {
      onHostSync(currentTrack.id, playbackState.status, nextSec);
    }, 250);
  };

  const handleResyncClick = () => {
    setAudioUnlocked(true);
    lastAutoSeekAtRef.current = 0;
    setSyncing(true);
    onResync();
    setTimeout(() => setSyncing(false), 600);
  };

  const handleUnlockAudio = () => {
    setAudioUnlocked(true);
    lastAutoSeekAtRef.current = 0;
    onResync();
  };

  const controlDisabledTip = 'Chỉ Chủ phòng mới có quyền điều khiển';
  const showAutoplayBanner = !isHost && !audioUnlocked && isPlaying;
  const displayDuration = duration > 0 ? duration : (currentTrack?.durationSec ?? 0);
  const progressPct =
    displayDuration > 0 ? Math.min(100, Math.max(0, (position / displayDuration) * 100)) : 0;
  const showVideoSurface = isYouTube && displayMode === 'video' && Boolean(currentTrack);
  const showCleanPauseVeil =
    showVideoSurface && (!effectivePlaying || unveiledTrackId !== currentTrackId);
  const showTwoColumnFocusLyrics = zenMode && lyricsOpen;

  const markArtworkFallback = () => {
    if (resolvedArtworkUrl && failedMaxResUrl !== resolvedArtworkUrl) {
      setFailedMaxResUrl(resolvedArtworkUrl);
    }
  };

  return (
    <div
      className={cn(
        'w-full transition-all duration-300',
        showTwoColumnFocusLyrics
          ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.85fr)] gap-8 items-center max-w-[1380px] mx-auto px-2 sm:px-6'
          : 'mx-auto max-w-4xl',
      )}
    >
      {/* Left Column: Clean 16:9 Stage + Floating Control Bar */}
      <div className="group/stage relative flex w-full min-w-0 flex-col gap-3">
        {/* Main 16:9 Showcase Wrapper with Vivid Ambilight Edge-Bleed Halo */}
        <div className="relative w-full">
          {safeArtworkUrl && (
            <img
              src={safeArtworkUrl}
              alt=""
              aria-hidden="true"
              onLoad={(e) => {
                if (
                  e.currentTarget.naturalWidth <= 120 &&
                  resolvedArtworkUrl?.includes('/maxresdefault.jpg')
                ) {
                  markArtworkFallback();
                }
              }}
              onError={markArtworkFallback}
              className={cn(
                'pointer-events-none select-none absolute -inset-10 h-[calc(100%+5rem)] w-[calc(100%+5rem)] rounded-3xl object-cover',
                'blur-[65px] saturate-[1.9] will-change-transform transition-all duration-1000',
                isPlaying ? 'opacity-85' : 'opacity-55',
              )}
            />
          )}

          {/* 16:9 Clean Glass Stage */}
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black/55 ring-1 ring-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-xl">
            {/* SoundCloud Invisible Audio Bridge */}
            {currentTrack && isSoundCloud && (
              <SoundCloudAudioBridge
                ref={scBridgeRef}
                trackUrl={currentTrack.trackUrl}
                playing={effectivePlaying}
                volumePercent={volume}
                onReady={() => {
                  if (isHost) return;
                  const now = Date.now();
                  const targetPos =
                    playbackState.status === 'PLAYING'
                      ? playbackState.position +
                        Math.max(0, (now - playbackState.serverTimestamp) / 1000)
                      : playbackState.position;
                  if (targetPos > SYNC_DRIFT_THRESHOLD_SEC) {
                    scBridgeRef.current?.seekTo(targetPos);
                  }
                }}
                onTimeUpdate={(sec) => {
                  positionRef.current = sec;
                  setPosition(sec);
                  usePlayerClockStore.getState().setProgress(sec, displayDuration);
                }}
                onDuration={(sec) => {
                  setDuration(sec);
                  usePlayerClockStore.getState().setProgress(positionRef.current, sec);
                }}
                onEnded={() => {
                  if (isHost) onSkip();
                }}
                onError={() => {
                  if (isHost && currentTrack) {
                    onTrackError(currentTrack.id, 'SOUNDCLOUD_WIDGET_ERROR');
                  }
                }}
              />
            )}

            {/* YouTube ReactPlayer — Strictly pointer-events-none so hover NEVER triggers YouTube UI */}
            {currentTrack && isYouTube && (
              <div
                className={cn(
                  'pointer-events-none select-none absolute inset-0 h-full w-full transition-opacity duration-300',
                  showVideoSurface ? 'opacity-100 z-10' : 'opacity-0 z-0',
                )}
              >
                <ReactPlayer
                  ref={ytPlayerRef}
                  src={currentTrack.trackUrl}
                  playing={effectivePlaying}
                  controls={false}
                  playsInline
                  volume={Math.min(1, Math.max(0, volume / 100))}
                  width="100%"
                  height="100%"
                  config={{
                    youtube: {
                      rel: 0,
                      iv_load_policy: 3,
                      disablekb: 1,
                      fs: 0,
                      cc_load_policy: 0,
                    },
                  }}
                  onReady={() => {
                    if (isHost) return;
                    const el = ytPlayerRef.current;
                    if (!el) return;
                    const now = Date.now();
                    const targetPos =
                      playbackState.status === 'PLAYING'
                        ? playbackState.position +
                          Math.max(0, (now - playbackState.serverTimestamp) / 1000)
                        : playbackState.position;
                    const current = Number.isFinite(el.currentTime) ? el.currentTime : 0;
                    if (Math.abs(current - targetPos) > SYNC_DRIFT_THRESHOLD_SEC) {
                      el.currentTime = targetPos;
                      lastAutoSeekAtRef.current = now;
                      lastHandledSyncTsRef.current = playbackState.serverTimestamp;
                    }
                  }}
                  onPlaying={() => {
                    if (!currentTrackId) return;
                    if (veilTimerRef.current) clearTimeout(veilTimerRef.current);
                    veilTimerRef.current = setTimeout(() => {
                      setUnveiledTrackId(currentTrackId);
                    }, UNVEIL_AFTER_PLAY_MS);
                  }}
                  onPause={() => {
                    if (veilTimerRef.current) clearTimeout(veilTimerRef.current);
                    setUnveiledTrackId(null);
                  }}
                  onTimeUpdate={(e) => {
                    const el = e.currentTarget;
                    if (Number.isFinite(el.currentTime)) {
                      positionRef.current = el.currentTime;
                      setPosition(el.currentTime);
                      const dur =
                        Number.isFinite(el.duration) && el.duration > 0
                          ? el.duration
                          : displayDuration;
                      usePlayerClockStore.getState().setProgress(el.currentTime, dur);
                    }
                  }}
                  onDurationChange={(e) => {
                    const el = e.currentTarget;
                    if (Number.isFinite(el.duration) && el.duration > 0) {
                      setDuration(el.duration);
                      usePlayerClockStore.getState().setProgress(positionRef.current, el.duration);
                    }
                  }}
                  onEnded={() => {
                    if (isHost) onSkip();
                  }}
                  onError={(e) => {
                    if (isHost && currentTrack) {
                      const code = e.currentTarget?.error?.code ?? 'YOUTUBE_MEDIA_ERROR';
                      onTrackError(currentTrack.id, code);
                    }
                  }}
                />
              </div>
            )}

            {/* Clean Pause & Startup Veil — Masks YouTube pause cards & initial title flash */}
            {showVideoSurface && (
              <div
                aria-hidden="true"
                className={cn(
                  'pointer-events-none select-none absolute inset-0 z-[15] flex items-center justify-center overflow-hidden bg-[#08090e] transition-opacity duration-300',
                  showCleanPauseVeil ? 'opacity-100' : 'opacity-0',
                )}
              >
                {safeArtworkUrl && (
                  <img
                    src={safeArtworkUrl}
                    alt=""
                    onLoad={(e) => {
                      if (
                        e.currentTarget.naturalWidth <= 120 &&
                        resolvedArtworkUrl?.includes('/maxresdefault.jpg')
                      ) {
                        markArtworkFallback();
                      }
                    }}
                    onError={markArtworkFallback}
                    className="absolute inset-0 h-full w-full scale-105 object-cover blur-md opacity-60 saturate-125"
                  />
                )}
                <div className="absolute inset-0 bg-black/45 backdrop-blur-sm" />

                <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/25 backdrop-blur-xl text-white shadow-2xl transition-transform duration-300">
                  {effectivePlaying ? (
                    <Loader2 className="h-5 w-5 animate-spin text-white/85" />
                  ) : (
                    <Play className="h-6 w-6 fill-white ml-0.5" />
                  )}
                </div>
              </div>
            )}

            {/* Transparent Click Shield over YouTube Video — Zero Hover Info, Direct Synced Play/Pause */}
            {showVideoSurface && !showAutoplayBanner && (
              <div
                role="button"
                tabIndex={0}
                aria-label={isPlaying ? 'Tạm dừng video' : 'Phát video'}
                onClick={handleStageShieldClick}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleStageShieldClick();
                  }
                }}
                className="absolute inset-0 z-20 cursor-pointer focus:outline-none"
              >
                {shieldNotice && (
                  <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-white/15 bg-black/65 px-3.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur-md">
                    {shieldNotice}
                  </div>
                )}
              </div>
            )}

            {/* Clean Artwork Showcase Foreground (shown for SoundCloud, Idle, or YouTube Artwork mode) */}
            {!showVideoSurface && (
              <div className="relative z-10 flex h-full w-full flex-col items-center justify-center p-6 text-center">
                {safeArtworkUrl && (
                  <img
                    src={safeArtworkUrl}
                    alt=""
                    aria-hidden="true"
                    onLoad={(e) => {
                      if (
                        e.currentTarget.naturalWidth <= 120 &&
                        resolvedArtworkUrl?.includes('/maxresdefault.jpg')
                      ) {
                        markArtworkFallback();
                      }
                    }}
                    onError={markArtworkFallback}
                    className="pointer-events-none select-none absolute inset-0 h-full w-full scale-110 object-cover blur-2xl opacity-45 saturate-150"
                  />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/30" />

                {currentTrack ? (
                  <div className="relative z-10 flex flex-col items-center gap-4 max-w-lg">
                    {/* Centered Crisp Square Artwork */}
                    <div
                      className={cn(
                        'relative h-32 w-32 sm:h-44 sm:w-44 md:h-52 md:w-52 overflow-hidden rounded-2xl ring-1 ring-white/20 shadow-[0_20px_50px_rgba(0,0,0,0.75)] transition-transform duration-700',
                        isPlaying ? 'scale-100' : 'scale-[0.97] opacity-90',
                      )}
                    >
                      {safeArtworkUrl ? (
                        <img
                          src={safeArtworkUrl}
                          alt={currentTrack.trackTitle}
                          onLoad={(e) => {
                            if (
                              e.currentTarget.naturalWidth <= 120 &&
                              resolvedArtworkUrl?.includes('/maxresdefault.jpg')
                            ) {
                              markArtworkFallback();
                            }
                          }}
                          onError={markArtworkFallback}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-white/[0.06]">
                          <Disc3
                            className={cn(
                              'h-14 w-14 text-white/70',
                              isPlaying && 'animate-spin',
                            )}
                          />
                        </div>
                      )}
                    </div>

                    {/* Minimalist Track Metadata & Pulse */}
                    <div className="space-y-1.5 px-4">
                      <div className="inline-flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className="border-white/15 bg-white/[0.06] text-[10px] text-white/80"
                        >
                          {currentTrack.sourceType}
                        </Badge>
                        {isPlaying && (
                          <span className="inline-flex h-3 items-end gap-0.5" aria-hidden="true">
                            {[0.5, 1, 0.65, 0.85].map((h, i) => (
                              <span
                                key={i}
                                style={{
                                  height: `${Math.round(h * 100)}%`,
                                  animationDelay: `${i * 140}ms`,
                                }}
                                className="w-0.5 rounded-full bg-white/80 animate-eq-bar"
                              />
                            ))}
                          </span>
                        )}
                      </div>
                      <h2 className="line-clamp-1 text-base sm:text-lg font-semibold tracking-tight text-white">
                        {currentTrack.trackTitle}
                      </h2>
                    </div>
                  </div>
                ) : (
                  <div className="relative z-10 flex flex-col items-center gap-2.5 text-white/60">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.05] ring-1 ring-white/10">
                      <Music2 className="h-6 w-6 text-white/70" />
                    </div>
                    <p className="text-sm font-medium text-white/85">Chưa có bài hát đang phát</p>
                    <p className="text-xs text-white/50 max-w-xs">
                      Dán link YouTube hoặc SoundCloud vào Hàng chờ để thắp sáng không gian phòng
                      nghe
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Browser Autoplay Policy Unlock Overlay */}
            {showAutoplayBanner && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
                <button
                  type="button"
                  onClick={handleUnlockAudio}
                  className="inline-flex items-center gap-2.5 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-slate-950 shadow-2xl transition-transform hover:scale-105 cursor-pointer"
                >
                  <Headphones className="h-4 w-4 text-primary" />
                  Nhấn để bắt đầu nghe &amp; đồng bộ với phòng
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Clean Floating Glass Control Bar */}
        <div
          className={cn(
            'relative z-20 rounded-2xl bg-white/[0.05] backdrop-blur-xl border border-white/[0.08] px-4 py-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.35)] transition-opacity duration-300',
            zenMode && 'opacity-75 hover:opacity-100 focus-within:opacity-100',
          )}
        >
          {/* Sleek Minimalist White Progress Bar */}
          <div className="mb-2.5 flex items-center gap-3">
            <span className="w-10 text-right font-mono text-[11px] text-white/55">
              {formatTime(position)}
            </span>

            <Tooltip content={isHost ? 'Tua thời gian phát' : controlDisabledTip} className="flex-1">
              <div
                className={cn(
                  'group/seek relative flex h-4 w-full items-center select-none',
                  (!isHost || !currentTrack) && 'opacity-60 cursor-not-allowed',
                )}
              >
                <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-white/90 transition-all duration-100"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div
                  className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 rounded-full bg-white shadow transition-transform duration-150 group-hover/seek:scale-125"
                  style={{ left: `${progressPct}%` }}
                />
                <input
                  type="range"
                  min={0}
                  max={displayDuration || 1}
                  step={1}
                  value={Math.min(position, displayDuration || 1)}
                  disabled={!isHost || !currentTrack}
                  aria-label="Thanh tiến trình bài hát"
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                />
              </div>
            </Tooltip>

            <span className="w-10 font-mono text-[11px] text-white/55">
              {formatTime(displayDuration)}
            </span>
          </div>

          {/* Bottom Control Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Left: Playback + Track Summary */}
            <div className="flex items-center gap-2 min-w-0">
              <Tooltip
                content={isHost ? (isPlaying ? 'Tạm dừng' : 'Phát nhạc') : controlDisabledTip}
              >
                <button
                  type="button"
                  disabled={!isHost || !currentTrack}
                  onClick={handleTogglePlay}
                  aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-slate-950 transition-transform hover:scale-105 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4 ml-0.5" />
                  )}
                </button>
              </Tooltip>

              <Tooltip content={isHost ? 'Bài tiếp theo' : controlDisabledTip}>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={!isHost || !currentTrack}
                  onClick={onSkip}
                  aria-label="Bài tiếp theo"
                  className="h-8 w-8 text-white/75 hover:text-white hover:bg-white/10"
                >
                  <SkipForward className="h-4 w-4" />
                </Button>
              </Tooltip>

              {!isHost && (
                <Tooltip content="Đồng bộ lại vị trí phát theo Host">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleResyncClick}
                    className="h-8 px-2.5 text-xs text-white/75 hover:text-white hover:bg-white/10"
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />
                    <span className="hidden sm:inline">Re-sync</span>
                  </Button>
                </Tooltip>
              )}

              <div className="hidden md:block min-w-0 pl-1">
                <p className="truncate text-xs font-medium text-white/90 max-w-[220px]">
                  {currentTrack?.trackTitle ?? 'Chưa có bài hát'}
                </p>
              </div>
            </div>

            {/* Right: Volume, Save, Video/Artwork, Lyrics (Focus Mode), Ambient, Focus Mode */}
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-2 w-28 sm:w-32 mr-1">
                <button
                  type="button"
                  onClick={() => setVolume((v) => (v > 0 ? 0 : 70))}
                  aria-label={volume === 0 ? 'Bật âm lượng' : 'Tắt âm lượng'}
                  className="text-white/65 hover:text-white cursor-pointer"
                >
                  {volume === 0 ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <Slider
                  value={volume}
                  min={0}
                  max={100}
                  onChange={setVolume}
                  ariaLabel="Âm lượng trình phát"
                />
              </div>

              <Tooltip content={saveNotice ?? (isTrackSaved ? 'Đã lưu bài hát' : 'Lưu bài hát')}>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={!currentTrack || saveMutation.isPending}
                  onClick={() => saveMutation.mutate()}
                  aria-label="Lưu bài hát"
                  className={cn(
                    'h-8 w-8 rounded-full hover:bg-white/10',
                    isTrackSaved ? 'text-accent' : 'text-white/70 hover:text-white',
                  )}
                >
                  {saveMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Bookmark className={cn('h-4 w-4', isTrackSaved && 'fill-accent')} />
                  )}
                </Button>
              </Tooltip>

              {/* Video / Artwork Toggle (YouTube only) */}
              {currentTrack && isYouTube && (
                <Tooltip
                  content={
                    displayMode === 'video'
                      ? 'Chuyển sang chế độ Ảnh bìa'
                      : 'Chuyển sang chế độ Video'
                  }
                >
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      setDisplayMode((m) => (m === 'video' ? 'artwork' : 'video'))
                    }
                    aria-label={
                      displayMode === 'video' ? 'Chuyển sang Ảnh bìa' : 'Chuyển sang Video'
                    }
                    className={cn(
                      'h-8 w-8 rounded-full hover:bg-white/10',
                      displayMode === 'video'
                        ? 'bg-white/15 text-white'
                        : 'text-white/70 hover:text-white',
                    )}
                  >
                    {displayMode === 'video' ? (
                      <ImageIcon className="h-4 w-4" />
                    ) : (
                      <Video className="h-4 w-4" />
                    )}
                  </Button>
                </Tooltip>
              )}

              {/* Synced Lyrics Column Toggle (shown in Focus Mode) */}
              {zenMode && onToggleLyrics && (
                <Tooltip content="Bật/Tắt phụ đề">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={onToggleLyrics}
                    aria-label="Bật/Tắt phụ đề"
                    className={cn(
                      'h-8 w-8 rounded-full hover:bg-white/10',
                      lyricsOpen ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white',
                    )}
                  >
                    <Subtitles className="h-4 w-4" />
                  </Button>
                </Tooltip>
              )}

              {/* Ambient Mixer Popover Trigger */}
              <div className="relative">
                <Tooltip content="Âm thanh nền (Ambient Mixer)">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setAmbientOpen((v) => !v)}
                    aria-label="Mở Ambient Mixer"
                    className={cn(
                      'h-8 w-8 hover:bg-white/10',
                      ambientOpen
                        ? 'bg-white/15 text-accent-hover'
                        : 'text-white/70 hover:text-white',
                    )}
                  >
                    <Sliders className="h-4 w-4" />
                  </Button>
                </Tooltip>

                {/* Keep AmbientMixer mounted so Web Audio continues playing when popover closes */}
                <div
                  className={cn(
                    'absolute bottom-full right-0 mb-3 w-[300px] sm:w-[460px] xl:w-[680px] z-40 transition-all duration-200 origin-bottom-right',
                    ambientOpen
                      ? 'opacity-100 scale-100 pointer-events-auto'
                      : 'opacity-0 scale-95 pointer-events-none',
                  )}
                >
                  <AmbientMixer />
                </div>
              </div>

              {/* Ambient Desk Companion (Document Picture-in-Picture) Trigger */}
              {onTogglePip && (
                <Tooltip
                  content={
                    !isPipSupported
                      ? 'Mini-Widget nổi hỗ trợ tốt nhất trên Chrome / Edge Desktop'
                      : isPipOpen
                        ? 'Đóng Mini-Widget'
                        : 'Mở Mini-Widget nổi trên màn hình'
                  }
                >
                  <span>
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={!isPipSupported}
                      onClick={onTogglePip}
                      aria-label={isPipOpen ? 'Đóng Mini-Widget' : 'Mở Mini-Widget nổi trên màn hình'}
                      className={cn(
                        'hidden sm:inline-flex h-8 w-8 rounded-full hover:bg-white/10',
                        isPipOpen
                          ? 'bg-white/15 text-white'
                          : 'text-white/70 hover:text-white disabled:opacity-35',
                      )}
                    >
                      <PictureInPicture2 className="h-4 w-4" />
                    </Button>
                  </span>
                </Tooltip>
              )}

              {/* Focus / Zen Mode Trigger */}
              <Tooltip
                content={
                  zenMode ? 'Thoát Focus Mode (Esc)' : 'Focus Mode (kèm phụ đề đồng bộ)'
                }
              >
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onToggleZenMode}
                  aria-label={zenMode ? 'Thoát Focus Mode' : 'Bật Focus Mode'}
                  className={cn(
                    'hidden lg:inline-flex h-8 w-8 hover:bg-white/10',
                    zenMode ? 'bg-white/15 text-primary-hover' : 'text-white/70 hover:text-white',
                  )}
                >
                  {zenMode ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                </Button>
              </Tooltip>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Edge-Dissolving Synced Lyrics Panel in Focus Mode */}
      {showTwoColumnFocusLyrics && (
        <div className="w-full min-w-0">
          <FocusLyricsPanel
            currentTrack={currentTrack}
            currentTime={position}
            duration={displayDuration}
            canSeek={isHost}
            onSeek={handleSeek}
          />
        </div>
      )}
    </div>
  );
}
