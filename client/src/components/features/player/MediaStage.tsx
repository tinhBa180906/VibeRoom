import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import ReactPlayer from 'react-player';
import {
  Bookmark,
  Clapperboard,
  Crop,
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
  Sparkles,
  Subtitles,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AmbientMixer } from '@/components/features/ambient/AmbientMixer';
import { Tooltip } from '@/components/ui';
import { useLiquidSheen } from '@/hooks/useLiquidSheen';
import { usePlayerClockStore } from '@/hooks/useSyncedLyrics';
import { cn } from '@/lib/utils';
import { getApiErrorCode } from '@/services/api';
import { savedTrackService } from '@/services/savedTrack.service';
import { PlaybackState, RealtimeQueueItem } from '@/stores/roomStore';
import {
  ARTWORK_PRESET_LABELS,
  ArtworkCropPreset,
  clampArtworkRatio,
  computeArtworkZoom,
  getArtworkCandidates,
  getInitialArtworkPreset,
  getNextArtworkPreset,
  isYouTubeHqFallbackUrl,
  PRESET_RATIO_MAP,
  saveArtworkPreset,
} from '@/utils/artwork';
import { FocusLyricsPanel } from './FocusLyricsPanel';
import { SoundCloudAudioBridge, SoundCloudBridgeHandle } from './SoundCloudAudioBridge';
import { WaveformScrubber } from './WaveformScrubber';

export interface MediaStageProps {
  currentTrack: RealtimeQueueItem | null;
  resolvedArtworkUrl: string | null;
  playbackState: PlaybackState;
  isHost: boolean;
  zenMode: boolean;
  lyricsOpen?: boolean;
  lyricsPickerOpen?: boolean;
  cinemaGlassActive?: boolean;
  isPipSupported?: boolean;
  isPipOpen?: boolean;
  onToggleZenMode: () => void;
  onToggleLyrics?: () => void;
  onOpenLyricsPicker?: () => void;
  onLyricsPickerOpenChange?: (open: boolean) => void;
  onToggleCinemaGlass?: () => void;
  onTogglePip?: () => void;
  onDisplayModeChange?: (mode: 'artwork' | 'video') => void;
  onHostSync: (trackId: string, status: 'PLAYING' | 'PAUSED', position: number) => void;
  onSkip: () => void;
  onTrackEnded?: (trackId: string) => void;
  onResync: () => void;
  onTrackError: (queueItemId: string, errorCode: string | number) => void;
}

const SYNC_DRIFT_THRESHOLD_SEC = 1.5;
const AUTO_SEEK_COOLDOWN_MS = 2000;
const UNVEIL_AFTER_PLAY_MS = 420;

function parseArtworkCardMeta(
  rawTitle: string,
  sourceLabel: string,
): { title: string; subtitle: string } {
  const match = rawTitle.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (match) {
    const left = match[1].trim();
    const right = match[2].trim();
    if (left.length >= 2 && right.length >= 2) {
      return { title: right, subtitle: `${left} · ${sourceLabel}` };
    }
  }
  return { title: rawTitle, subtitle: sourceLabel };
}

interface ConsoleUtilityButtonProps {
  active?: boolean;
  disabled?: boolean;
  ariaLabel: string;
  onClick: () => void;
  style?: React.CSSProperties;
  className?: string;
  children: React.ReactNode;
}

function ConsoleUtilityButton({
  active = false,
  disabled = false,
  ariaLabel,
  onClick,
  style,
  className,
  children,
}: ConsoleUtilityButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={ariaLabel}
      style={style}
      className={cn(
        'relative flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-full transition-all duration-200 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed',
        active
          ? 'bg-white/15 text-white'
          : 'text-white/60 hover:bg-white/[0.08] hover:text-white',
        className,
      )}
    >
      {children}
      {active && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-white shadow-[0_0_6px_white]"
        />
      )}
    </button>
  );
}

export function MediaStage({
  currentTrack,
  resolvedArtworkUrl,
  playbackState,
  isHost,
  zenMode,
  lyricsOpen = true,
  lyricsPickerOpen = false,
  cinemaGlassActive = false,
  isPipSupported = false,
  isPipOpen = false,
  onToggleZenMode,
  onToggleLyrics,
  onOpenLyricsPicker,
  onLyricsPickerOpenChange,
  onToggleCinemaGlass,
  onTogglePip,
  onDisplayModeChange,
  onHostSync,
  onSkip,
  onTrackEnded,
  onResync,
  onTrackError,
}: MediaStageProps) {
  const queryClient = useQueryClient();
  const consoleSheen = useLiquidSheen<HTMLDivElement>();
  const lyricsPillSheen = useLiquidSheen<HTMLButtonElement>();
  const ytPlayerRef = useRef<HTMLVideoElement | null>(null);
  const scBridgeRef = useRef<SoundCloudBridgeHandle | null>(null);
  const positionRef = useRef<number>(0);
  const seekDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const veilTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shieldNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cropRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHandledSyncTsRef = useRef<number>(0);
  const lastAutoSeekAtRef = useRef<number>(0);
  const lastEndedCycleKeyRef = useRef<string | null>(null);

  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(currentTrack?.durationSec ?? 0);
  const [volume, setVolume] = useState(70);
  const [savedTrackIds, setSavedTrackIds] = useState<Set<string>>(() => new Set());
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(isHost);
  const [displayMode, setDisplayMode] = useState<'artwork' | 'video'>('artwork');
  const [mobileLyricsOpen, setMobileLyricsOpen] = useState(false);
  const [touchCropRevealed, setTouchCropRevealed] = useState(false);
  const [ambientOpen, setAmbientOpen] = useState(false);
  const [fallbackTrackUrl, setFallbackTrackUrl] = useState<string | null>(null);
  const [loadedArtworkMeta, setLoadedArtworkMeta] = useState<{
    url: string;
    ratio: number;
  } | null>(null);
  const [presetOverride, setPresetOverride] = useState<{
    trackUrl: string;
    preset: ArtworkCropPreset;
  } | null>(null);
  const [unveiledTrackId, setUnveiledTrackId] = useState<string | null>(null);
  const [shieldNotice, setShieldNotice] = useState<string | null>(null);

  const currentTrackId = currentTrack?.id ?? null;
  const currentTrackUrl = currentTrack?.trackUrl ?? null;
  const isSoundCloud = currentTrack?.sourceType === 'SOUNDCLOUD';
  const isYouTube =
    currentTrack?.sourceType === 'YOUTUBE' ||
    (currentTrack?.sourceType === 'PRESET' && !isSoundCloud);
  const isPlaying = playbackState.status === 'PLAYING' && Boolean(currentTrackId);
  const effectivePlaying = isPlaying && (isHost || audioUnlocked);
  const isTrackSaved = Boolean(currentTrackId && savedTrackIds.has(currentTrackId));

  const artworkCandidates = getArtworkCandidates(
    currentTrackUrl,
    resolvedArtworkUrl ?? currentTrack?.thumbnailUrl,
    currentTrack?.sourceType,
  );
  const hasSwitchedToFallback = Boolean(
    currentTrackUrl && fallbackTrackUrl === currentTrackUrl && artworkCandidates.fallback,
  );
  const safeArtworkUrl = hasSwitchedToFallback
    ? artworkCandidates.fallback
    : artworkCandidates.primary;
  const isUsingHqFallback = hasSwitchedToFallback || isYouTubeHqFallbackUrl(safeArtworkUrl);

  const activeCropPreset: ArtworkCropPreset =
    currentTrack && currentTrackUrl
      ? presetOverride?.trackUrl === currentTrackUrl
        ? presetOverride.preset
        : getInitialArtworkPreset(
            currentTrackUrl,
            currentTrack.sourceType,
            currentTrack.trackTitle,
            resolvedArtworkUrl ?? currentTrack.thumbnailUrl,
          )
      : 'auto';

  const naturalArtworkRatio =
    safeArtworkUrl && loadedArtworkMeta?.url === safeArtworkUrl
      ? loadedArtworkMeta.ratio
      : null;

  const effectiveArtworkRatio =
    activeCropPreset !== 'auto'
      ? PRESET_RATIO_MAP[activeCropPreset]
      : isUsingHqFallback
        ? 16 / 9
        : clampArtworkRatio(naturalArtworkRatio ?? (isSoundCloud ? 1 : 16 / 9));

  const artworkZoom = computeArtworkZoom(
    activeCropPreset,
    effectiveArtworkRatio,
    isUsingHqFallback,
  );

  useEffect(() => {
    return () => {
      if (seekDebounceRef.current) clearTimeout(seekDebounceRef.current);
      if (veilTimerRef.current) clearTimeout(veilTimerRef.current);
      if (shieldNoticeTimerRef.current) clearTimeout(shieldNoticeTimerRef.current);
      if (cropRevealTimerRef.current) clearTimeout(cropRevealTimerRef.current);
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

  // Drift-compensated sync for Listener + Single-track Circular Loop restart for Host
  useEffect(() => {
    if (!currentTrackId) return;
    if (playbackState.serverTimestamp === lastHandledSyncTsRef.current) return;

    if (isHost) {
      lastHandledSyncTsRef.current = playbackState.serverTimestamp;
      // When server loops a single-track room back to 0:00, restart media cleanly
      if (
        playbackState.trackId === currentTrackId &&
        playbackState.status === 'PLAYING' &&
        playbackState.position === 0
      ) {
        positionRef.current = 0;
        if (isSoundCloud) {
          scBridgeRef.current?.seekTo(0);
        } else if (ytPlayerRef.current) {
          const el = ytPlayerRef.current;
          if (el.ended || el.currentTime > 1.5) {
            el.currentTime = 0;
            void el.play?.().catch(() => undefined);
          }
        }
      }
      return;
    }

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
    playbackState.trackId,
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
    usePlayerClockStore
      .getState()
      .setProgress(nextSec, duration > 0 ? duration : currentTrack.durationSec);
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

  const handleSeekRef = useRef(handleSeek);

  useEffect(() => {
    handleSeekRef.current = handleSeek;
  });

  useEffect(() => {
    usePlayerClockStore.getState().setSeekHandler((sec) => handleSeekRef.current(sec));
    return () => {
      usePlayerClockStore.getState().setSeekHandler(null);
    };
  }, []);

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

  const handleMediaEnded = () => {
    if (!isHost || !currentTrack) return;
    const cycleKey = `${currentTrack.id}::${playbackState.serverTimestamp}`;
    if (lastEndedCycleKeyRef.current === cycleKey) return;
    lastEndedCycleKeyRef.current = cycleKey;

    if (onTrackEnded) {
      onTrackEnded(currentTrack.id);
    } else {
      onSkip();
    }
  };

  const controlDisabledTip = 'Chỉ Chủ phòng mới có quyền điều khiển';
  const showAutoplayBanner = !isHost && !audioUnlocked && isPlaying;
  const displayDuration = duration > 0 ? duration : (currentTrack?.durationSec ?? 0);
  const isCinemaGlassActive = Boolean(cinemaGlassActive && currentTrack && isYouTube);
  const showVideoSurface =
    isYouTube && displayMode === 'video' && Boolean(currentTrack) && !isCinemaGlassActive;
  const showCleanPauseVeil =
    showVideoSurface && (!effectivePlaying || unveiledTrackId !== currentTrackId);
  const showTwoColumnFocusLyrics = zenMode && lyricsOpen;
  const sourceDisplayLabel = isSoundCloud ? 'SoundCloud' : 'YouTube';

  const markArtworkFallback = () => {
    if (
      currentTrackUrl &&
      artworkCandidates.fallback &&
      fallbackTrackUrl !== currentTrackUrl
    ) {
      setFallbackTrackUrl(currentTrackUrl);
    }
  };

  const handleAuxiliaryArtworkLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (
      !hasSwitchedToFallback &&
      e.currentTarget.naturalWidth <= 120 &&
      safeArtworkUrl?.includes('/maxresdefault.jpg')
    ) {
      markArtworkFallback();
    }
  };

  const handlePrimaryArtworkLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = e.currentTarget;
    if (
      !hasSwitchedToFallback &&
      naturalWidth <= 120 &&
      safeArtworkUrl?.includes('/maxresdefault.jpg')
    ) {
      markArtworkFallback();
      return;
    }

    if (safeArtworkUrl && naturalWidth > 0 && naturalHeight > 0) {
      const measuredRatio = naturalWidth / naturalHeight;
      if (
        loadedArtworkMeta?.url !== safeArtworkUrl ||
        Math.abs(loadedArtworkMeta.ratio - measuredRatio) > 0.005
      ) {
        setLoadedArtworkMeta({ url: safeArtworkUrl, ratio: measuredRatio });
      }
    }
  };

  const revealTouchCropPill = () => {
    setTouchCropRevealed(true);
    if (cropRevealTimerRef.current) clearTimeout(cropRevealTimerRef.current);
    cropRevealTimerRef.current = setTimeout(() => {
      setTouchCropRevealed(false);
    }, 3000);
  };

  const handleArtworkPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') {
      revealTouchCropPill();
    }
  };

  const handleCycleCropPreset = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!currentTrackUrl) return;
    if (touchCropRevealed) {
      revealTouchCropPill();
    }
    const nextPreset = getNextArtworkPreset(activeCropPreset);
    saveArtworkPreset(currentTrackUrl, nextPreset);
    setPresetOverride({ trackUrl: currentTrackUrl, preset: nextPreset });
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
      {/* Left Column: Clean 16:9 Stage + Luminous Waveform Console */}
      <div className="group/stage relative flex w-full min-w-0 min-h-0 flex-col gap-2.5">
        {/* Main 16:9 Showcase Wrapper (Zero ambient bleed in Video/Cinema mode; seamless bleed in Focus Artwork mode) */}
        <div className="relative w-full min-h-0">
          {!showVideoSurface && !isCinemaGlassActive && safeArtworkUrl && (
            <img
              src={safeArtworkUrl}
              alt=""
              aria-hidden="true"
              onLoad={handleAuxiliaryArtworkLoad}
              onError={markArtworkFallback}
              className={cn(
                'pointer-events-none select-none absolute -inset-10 h-[calc(100%+5rem)] w-[calc(100%+5rem)] rounded-3xl object-cover',
                zenMode
                  ? 'blur-[85px] saturate-[1.75] will-change-transform transition-all duration-1000'
                  : 'blur-[65px] saturate-[1.9] will-change-transform transition-all duration-1000',
                isPlaying ? (zenMode ? 'opacity-70' : 'opacity-85') : 'opacity-48',
              )}
            />
          )}

          {/* 16:9 Clean Glass Stage (Transparent & overflow-visible in Cinema Glass so fixed MV never traps) */}
          <div
            className={cn(
              'relative w-full max-h-[calc(100dvh-256px)] min-h-[176px] rounded-2xl transition-all duration-500',
              isCinemaGlassActive ? 'overflow-visible bg-transparent shadow-none' : 'overflow-hidden',
              showVideoSurface ? 'aspect-video' : 'aspect-[4/3] sm:aspect-video',
              !isCinemaGlassActive &&
                (showVideoSurface
                  ? 'bg-black/85 ring-1 ring-white/10 shadow-2xl'
                  : zenMode
                    ? 'bg-white/[0.015] ring-1 ring-white/[0.06] shadow-[0_20px_60px_rgba(0,0,0,0.26)] backdrop-blur-md'
                    : 'bg-black/50 ring-1 ring-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-xl'),
            )}
          >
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
                onEnded={handleMediaEnded}
                onError={() => {
                  if (isHost && currentTrack) {
                    onTrackError(currentTrack.id, 'SOUNDCLOUD_WIDGET_ERROR');
                  }
                }}
              />
            )}

            {/* Single YouTube ReactPlayer — Never unmounts across Artwork / Video / Cinema Glass */}
            {currentTrack && isYouTube && (
              <div
                className={cn(
                  'pointer-events-none select-none transition-opacity duration-500',
                  isCinemaGlassActive
                    ? 'fixed inset-0 z-0 overflow-hidden bg-[#06080e] opacity-100'
                    : cn(
                        'absolute inset-0 h-full w-full',
                        showVideoSurface ? 'opacity-100 z-10' : 'opacity-0 z-0',
                      ),
                )}
              >
                <div
                  className={cn(
                    'transition-all duration-500 ease-out',
                    isCinemaGlassActive
                      ? cn(
                          'absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[max(100vw,177.78dvh)] h-[max(100dvh,56.25vw)]',
                          effectivePlaying
                            ? 'opacity-85 scale-[1.02]'
                            : 'opacity-40 blur-[3px] scale-100',
                        )
                      : 'h-full w-full',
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
                  onEnded={handleMediaEnded}
                  onError={(e) => {
                    if (isHost && currentTrack) {
                      const code = e.currentTarget?.error?.code ?? 'YOUTUBE_MEDIA_ERROR';
                      onTrackError(currentTrack.id, code);
                    }
                  }}
                />
                </div>
              </div>
            )}

            {/* Smart Two-Zone Anti-Glare Scrim over Full-Bleed Cinema Glass MV */}
            {isCinemaGlassActive && (
              <div
                aria-hidden="true"
                className="pointer-events-none select-none fixed inset-0 z-[1]"
                style={{
                  backgroundImage: [
                    'linear-gradient(90deg, rgba(6, 8, 14, 0.24) 0%, rgba(6, 8, 14, 0.44) 48%, rgba(6, 8, 14, 0.72) 100%)',
                    'linear-gradient(180deg, rgba(6, 8, 14, 0.56) 0%, rgba(6, 8, 14, 0) 22%, rgba(6, 8, 14, 0) 62%, rgba(6, 8, 14, 0.8) 100%)',
                  ].join(', '),
                }}
              />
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
                    onLoad={handleAuxiliaryArtworkLoad}
                    onError={markArtworkFallback}
                    className={cn(
                      'absolute inset-0 h-full w-full object-cover blur-md opacity-60 saturate-125',
                      isUsingHqFallback ? 'scale-[1.35]' : 'scale-105',
                    )}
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

            {/* Universal Adaptive Artwork Stage (Unified Liquid Glass Artwork Card) */}
            {!showVideoSurface && (
              <div
                className={cn(
                  'relative z-10 flex h-full w-full items-center justify-center p-2.5 sm:p-4 text-center [container-type:inline-size]',
                  zenMode
                    ? showTwoColumnFocusLyrics
                      ? '[--art-max-h:120px] sm:[--art-max-h:148px] lg:[--art-max-h:164px]'
                      : '[--art-max-h:132px] sm:[--art-max-h:164px] lg:[--art-max-h:180px]'
                    : '[--art-max-h:126px] sm:[--art-max-h:122px] lg:[--art-max-h:132px]',
                )}
              >
                {!isCinemaGlassActive && safeArtworkUrl && (
                  <img
                    src={safeArtworkUrl}
                    alt=""
                    aria-hidden="true"
                    onLoad={handleAuxiliaryArtworkLoad}
                    onError={markArtworkFallback}
                    className={cn(
                      'pointer-events-none select-none absolute inset-0 h-full w-full object-cover blur-2xl saturate-150 transition-opacity duration-700',
                      zenMode ? 'opacity-32' : 'opacity-45',
                      isUsingHqFallback ? 'scale-[1.35]' : 'scale-110',
                    )}
                  />
                )}
                {!isCinemaGlassActive && (
                  <div
                    className={cn(
                      'pointer-events-none absolute inset-0 bg-gradient-to-t transition-opacity duration-500',
                      zenMode
                        ? 'from-black/35 via-transparent to-black/10'
                        : 'from-black/70 via-black/20 to-black/30',
                    )}
                  />
                )}

                {currentTrack ? (
                  (() => {
                    const cardMeta = parseArtworkCardMeta(
                      currentTrack.trackTitle,
                      sourceDisplayLabel,
                    );
                    return (
                      <div
                        key={currentTrack.id}
                        className="relative z-10 flex flex-col items-center justify-center animate-artwork-enter"
                      >
                        {/* Unified Liquid Glass Artwork Card */}
                        <div
                          style={{
                            boxShadow:
                              '0 28px 70px -16px rgba(0, 0, 0, 0.72), 0 0 60px -18px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.28)',
                          }}
                          className={cn(
                            'liquid-glass-card flex flex-col items-stretch overflow-hidden rounded-[24px] sm:rounded-[28px] transition-all duration-500 ease-out',
                            isPlaying
                              ? 'scale-100 saturate-100 opacity-100'
                              : 'scale-[0.96] saturate-[0.88] opacity-95',
                          )}
                        >
                          {/* Top Adaptive Artwork Frame */}
                          <div
                            onPointerUp={handleArtworkPointerUp}
                            style={{
                              aspectRatio: String(effectiveArtworkRatio),
                              height: `min(var(--art-max-h), calc(80cqw / ${effectiveArtworkRatio}))`,
                            }}
                            className="group/artwork relative overflow-hidden"
                          >
                            {safeArtworkUrl ? (
                              <img
                                src={safeArtworkUrl}
                                alt={currentTrack.trackTitle}
                                onLoad={handlePrimaryArtworkLoad}
                                onError={markArtworkFallback}
                                style={{
                                  transform: artworkZoom > 1 ? `scale(${artworkZoom})` : undefined,
                                }}
                                className="h-full w-full object-cover object-center transition-transform duration-300"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center bg-white/[0.06]">
                                <Disc3
                                  className={cn(
                                    'h-12 w-12 text-white/70',
                                    isPlaying && 'animate-spin',
                                  )}
                                />
                              </div>
                            )}

                            {/* Subtle Hover / Tap-to-Reveal Aspect Ratio Switcher Pill */}
                            {safeArtworkUrl && (
                              <div
                                className={cn(
                                  'absolute bottom-2 right-2 z-20 opacity-0 transition-opacity duration-200 [@media(hover:hover)]:group-hover/artwork:opacity-100 focus-within:opacity-100',
                                  touchCropRevealed && 'opacity-100',
                                )}
                              >
                                <Tooltip
                                  side="top"
                                  content={`Tỷ lệ khung ảnh: ${ARTWORK_PRESET_LABELS[activeCropPreset]} (nhấn để đổi)`}
                                >
                                  <button
                                    type="button"
                                    onClick={handleCycleCropPreset}
                                    aria-label={`Đổi tỷ lệ ảnh bìa (hiện tại: ${ARTWORK_PRESET_LABELS[activeCropPreset]})`}
                                    className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/60 px-2 py-0.5 text-[10px] font-medium tracking-wide text-white/90 backdrop-blur-md shadow-md transition-colors hover:border-white/35 hover:bg-black/80 hover:text-white cursor-pointer"
                                  >
                                    <Crop className="h-2.5 w-2.5 text-white/75" />
                                    <span>{ARTWORK_PRESET_LABELS[activeCropPreset]}</span>
                                  </button>
                                </Tooltip>
                              </div>
                            )}
                          </div>

                          {/* Seamless Frosted Footer Strip */}
                          <div
                            style={{
                              background:
                                'linear-gradient(180deg, rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.14) 0%, rgba(12, 14, 22, 0.52) 100%)',
                              backdropFilter: 'blur(22px) saturate(180%)',
                              WebkitBackdropFilter: 'blur(22px) saturate(180%)',
                            }}
                            className="w-0 min-w-full border-t border-white/15 px-3.5 py-2 sm:px-4 sm:py-2.5 text-left"
                          >
                            <p className="truncate text-xs sm:text-sm font-semibold leading-snug text-white">
                              {cardMeta.title}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] sm:text-xs text-white/65">
                              {cardMeta.subtitle}
                            </p>
                          </div>
                        </div>

                        {/* Floating Liquid Glass "Đổi bản lời" Pill (Desktop & Tablet >= sm) */}
                        {onOpenLyricsPicker && (
                          <button
                            type="button"
                            onClick={onOpenLyricsPicker}
                            {...lyricsPillSheen}
                            aria-label="Đổi bản lời bài hát"
                            className="liquid-glass-pill liquid-sheen-surface mt-2.5 hidden sm:inline-flex h-7 items-center rounded-full px-3 text-[11px] font-medium text-white/85 hover:text-white cursor-pointer"
                          >
                            <span className="relative z-[1] inline-flex items-center gap-1.5">
                              <Sparkles className="h-3 w-3 text-white/80" />
                              <span>Đổi bản lời</span>
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })()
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

            {/* In-Stage Mobile / Tablet Synced Lyrics Overlay (< lg) */}
            {!zenMode && mobileLyricsOpen && (
              <div className="absolute inset-0 z-[25] flex flex-col bg-[#080910]/82 px-3.5 py-2.5 backdrop-blur-xl lg:hidden animate-artwork-enter">
                <FocusLyricsPanel
                  currentTrack={currentTrack}
                  currentTime={position}
                  duration={displayDuration}
                  canSeek={isHost}
                  compact
                  onSeek={handleSeek}
                />
              </div>
            )}

            {/* Browser Autoplay Policy Unlock Overlay */}
            {showAutoplayBanner && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
                <button
                  type="button"
                  onClick={handleUnlockAudio}
                  className="inline-flex items-center gap-2.5 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-zinc-950 shadow-2xl transition-transform hover:scale-105 cursor-pointer"
                >
                  <Headphones className="h-4 w-4 text-zinc-900" />
                  Nhấn để bắt đầu nghe &amp; đồng bộ với phòng
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Luminous Waveform Console (Apple Liquid Glass Dock + 60fps Pointer Sheen) */}
        <div
          {...consoleSheen}
          className={cn(
            'liquid-glass-dock liquid-sheen-surface z-20 rounded-2xl sm:rounded-[26px] px-3.5 py-2.5 sm:px-5 sm:py-3.5 transition-opacity duration-300',
            zenMode && 'opacity-85 hover:opacity-100 focus-within:opacity-100',
          )}
        >
          <div className="relative z-[1] space-y-2 sm:space-y-2.5">
            {/* Top Strip: Adaptive Waveform Scrubber */}
            <WaveformScrubber
              seed={currentTrack ? `${currentTrack.trackUrl}::${currentTrack.trackTitle}` : ''}
              currentTime={position}
              duration={displayDuration}
              isPlaying={effectivePlaying}
              canSeek={isHost && Boolean(currentTrack)}
              onSeek={handleSeek}
            />

            {/* Bottom 3-Zone Boutique Audio Console */}
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3 pt-0.5">
            {/* Zone 1 (Left): Mini Vinyl Disc + Live Sync Identity */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                style={{ animationPlayState: effectivePlaying ? 'running' : 'paused' }}
                className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full bg-zinc-900 ring-1 ring-white/25 shadow-[0_4px_14px_rgba(0,0,0,0.5)] animate-vinyl-spin"
              >
                {safeArtworkUrl ? (
                  <img
                    src={safeArtworkUrl}
                    alt=""
                    aria-hidden="true"
                    onLoad={handleAuxiliaryArtworkLoad}
                    onError={markArtworkFallback}
                    className={cn(
                      'h-full w-full object-cover',
                      isUsingHqFallback && 'scale-[1.35]',
                    )}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-white/10 to-black/60">
                    <Disc3 className="h-4 w-4 text-white/55" />
                  </div>
                )}
                {/* Subtle Vinyl Groove Sheen & Center Spindle Hole */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle,transparent_28%,rgba(0,0,0,0.26)_66%,rgba(255,255,255,0.14)_100%)]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#09090d] ring-1 ring-white/40"
                />
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-white/90">
                  {currentTrack?.trackTitle ?? 'Chưa có bài phát'}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-white/45">
                  {effectivePlaying && (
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
                  <span className="truncate">
                    {currentTrack
                      ? `${isPlaying ? 'Đang đồng bộ' : 'Đang tạm dừng'} · ${sourceDisplayLabel}`
                      : 'Sẵn sàng đồng bộ'}
                  </span>

                  {!isHost && currentTrack && (
                    <Tooltip content="Đồng bộ lại vị trí phát theo Host">
                      <button
                        type="button"
                        onClick={handleResyncClick}
                        aria-label="Đồng bộ lại với Host"
                        className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-1.5 py-0 text-[10px] text-white/75 hover:bg-white/12 hover:text-white transition-colors shrink-0 cursor-pointer"
                      >
                        <RefreshCw className={cn('h-2.5 w-2.5', syncing && 'animate-spin')} />
                        <span>Sync</span>
                      </button>
                    </Tooltip>
                  )}
                </div>
              </div>
            </div>

            {/* Mobile Unified Control Row (< sm) / Desktop Direct Grid Children (sm:contents) */}
            <div className="flex items-center justify-between gap-2 pt-0.5 sm:contents">
              {/* Zone 2 (Center): Hero Luminous Orb Transport Cluster */}
              <div className="flex items-center justify-center gap-2 sm:gap-2.5 sm:justify-self-center">
                <Tooltip content={saveNotice ?? (isTrackSaved ? 'Đã lưu vào thư viện' : 'Lưu bài hát')}>
                  <span>
                    <ConsoleUtilityButton
                      active={isTrackSaved}
                      disabled={!currentTrack || saveMutation.isPending}
                      ariaLabel="Lưu bài hát"
                      onClick={() => saveMutation.mutate()}
                    >
                      {saveMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Bookmark className={cn('h-4 w-4', isTrackSaved && 'fill-white')} />
                      )}
                    </ConsoleUtilityButton>
                  </span>
                </Tooltip>

                <Tooltip content={isHost ? (isPlaying ? 'Tạm dừng' : 'Phát nhạc') : controlDisabledTip}>
                  <span className="relative inline-flex items-center justify-center">
                    {isPlaying && (
                      <span
                        aria-hidden="true"
                        style={{
                          backgroundColor: 'rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.38)',
                        }}
                        className="pointer-events-none absolute -inset-2 rounded-full blur-md transition-colors duration-700"
                      />
                    )}
                    <button
                      type="button"
                      disabled={!isHost || !currentTrack}
                      onClick={handleTogglePlay}
                      aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                      style={
                        isPlaying
                          ? {
                              boxShadow:
                                '0 0 26px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.38), 0 0 12px rgba(255, 255, 255, 0.3)',
                            }
                          : undefined
                      }
                      className={cn(
                        'relative z-10 flex h-12 w-12 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950 transition-[transform,box-shadow] duration-500 hover:scale-105 active:scale-95 shadow-[0_0_22px_rgba(255,255,255,0.28)] cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed disabled:hover:scale-100',
                        isPlaying && 'ring-4 ring-white/15',
                      )}
                    >
                      {isPlaying ? (
                        <Pause className="h-4 w-4 fill-zinc-950" />
                      ) : (
                        <Play className="h-4 w-4 fill-zinc-950 ml-0.5" />
                      )}
                    </button>
                  </span>
                </Tooltip>

                <Tooltip content={isHost ? 'Bài tiếp theo' : controlDisabledTip}>
                  <span>
                    <button
                      type="button"
                      disabled={!isHost || !currentTrack}
                      onClick={onSkip}
                      aria-label="Bài tiếp theo"
                      className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-full text-white/75 transition-all duration-200 hover:translate-x-0.5 hover:bg-white/10 hover:text-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed disabled:hover:translate-x-0"
                    >
                      <SkipForward className="h-4 w-4" />
                    </button>
                  </span>
                </Tooltip>
              </div>

              {/* Zone 3 (Right): Luminous Monochrome Volume + Glass Utility Dock */}
              <div className="flex items-center justify-end gap-2.5 min-w-0">
                {/* Pure White Monochrome Volume Slider (Hidden on < sm where OS hardware volume keys apply) */}
                <div className="group/vol hidden sm:flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVolume((v) => (v > 0 ? 0 : 70))}
                    aria-label={volume === 0 ? 'Bật âm lượng' : 'Tắt âm lượng'}
                    className="text-white/60 hover:text-white transition-colors cursor-pointer"
                  >
                    {volume === 0 ? (
                      <VolumeX className="h-4 w-4" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>

                  <div className="relative flex h-5 w-20 xl:w-24 items-center select-none">
                    <div className="h-1 w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full transition-[width,background-color,box-shadow] duration-150"
                        style={{
                          width: `${volume}%`,
                          backgroundColor: 'var(--vibe-accent, #ffffff)',
                          boxShadow: '0 0 8px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.45)',
                        }}
                      />
                    </div>
                    <span
                      aria-hidden="true"
                      style={{
                        left: `${volume}%`,
                        boxShadow: '0 0 8px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.72)',
                      }}
                      className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-white opacity-0 scale-75 transition-all duration-150 group-hover/vol:opacity-100 group-hover/vol:scale-100 group-focus-within/vol:opacity-100 group-focus-within/vol:scale-100"
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={volume}
                      aria-label="Âm lượng trình phát"
                      onChange={(e) => setVolume(Number(e.target.value))}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </div>
                </div>

                {/* Glass Utility Tray with macOS-style Luminous White Active Dots */}
                <div className="flex items-center gap-0.5 rounded-full border border-white/[0.07] bg-white/[0.04] px-1 sm:px-1.5 py-0.5 sm:py-1">
                  {/* Video / Artwork Toggle (YouTube only) */}
                  {currentTrack && isYouTube && (
                    <Tooltip
                      content={
                        showVideoSurface
                          ? 'Chuyển sang chế độ Ảnh bìa'
                          : 'Chuyển sang chế độ Video'
                      }
                    >
                      <span>
                        <ConsoleUtilityButton
                          active={showVideoSurface}
                          ariaLabel={
                            showVideoSurface ? 'Chuyển sang Ảnh bìa' : 'Chuyển sang Video'
                          }
                          onClick={() =>
                            setDisplayMode((m) => {
                              const next = m === 'video' && !isCinemaGlassActive ? 'artwork' : 'video';
                              if (next === 'video') {
                                setMobileLyricsOpen(false);
                              }
                              onDisplayModeChange?.(next);
                              return next;
                            })
                          }
                        >
                          {showVideoSurface ? (
                            <ImageIcon className="h-4 w-4" />
                          ) : (
                            <Video className="h-4 w-4" />
                          )}
                        </ConsoleUtilityButton>
                      </span>
                    </Tooltip>
                  )}

                  {/* Cinema Glass Full-Bleed MV Backdrop Toggle (Desktop >= lg, YouTube only) */}
                  {currentTrack && isYouTube && onToggleCinemaGlass && (
                    <Tooltip
                      content={
                        isCinemaGlassActive
                          ? 'Tắt nền MV kính lỏng (Cinema Glass)'
                          : 'Nền MV kính lỏng (Cinema Glass)'
                      }
                    >
                      <span className="hidden lg:inline-flex">
                        <ConsoleUtilityButton
                          active={isCinemaGlassActive}
                          ariaLabel={
                            isCinemaGlassActive
                              ? 'Tắt nền MV kính lỏng (Cinema Glass)'
                              : 'Bật nền MV kính lỏng (Cinema Glass)'
                          }
                          style={
                            isCinemaGlassActive
                              ? {
                                  borderColor: 'rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.55)',
                                  boxShadow:
                                    '0 0 14px rgba(var(--vibe-accent-rgb, 255, 255, 255), 0.35)',
                                }
                              : undefined
                          }
                          className={cn(isCinemaGlassActive && 'liquid-glass-pill text-white')}
                          onClick={() => {
                            if (!isCinemaGlassActive) {
                              setDisplayMode('artwork');
                            }
                            onToggleCinemaGlass();
                          }}
                        >
                          <Clapperboard className="h-4 w-4" />
                        </ConsoleUtilityButton>
                      </span>
                    </Tooltip>
                  )}

                  {/* Mobile / Tablet In-Stage Lyrics Toggle (< lg) */}
                  {!zenMode && (
                    <Tooltip content={mobileLyricsOpen ? 'Ẩn lời bài hát' : 'Hiện lời bài hát'}>
                      <span className="inline-flex lg:hidden">
                        <ConsoleUtilityButton
                          active={mobileLyricsOpen}
                          ariaLabel={mobileLyricsOpen ? 'Ẩn lời bài hát' : 'Hiện lời bài hát'}
                          onClick={() =>
                            setMobileLyricsOpen((prev) => {
                              const next = !prev;
                              if (next && displayMode === 'video') {
                                setDisplayMode('artwork');
                                onDisplayModeChange?.('artwork');
                              }
                              return next;
                            })
                          }
                        >
                          <Subtitles className="h-4 w-4" />
                        </ConsoleUtilityButton>
                      </span>
                    </Tooltip>
                  )}

                  {/* Synced Lyrics Column Toggle (shown in Desktop Focus Mode) */}
                  {zenMode && onToggleLyrics && (
                    <Tooltip content="Bật/Tắt phụ đề">
                      <span>
                        <ConsoleUtilityButton
                          active={lyricsOpen}
                          ariaLabel="Bật/Tắt phụ đề"
                          onClick={onToggleLyrics}
                        >
                          <Subtitles className="h-4 w-4" />
                        </ConsoleUtilityButton>
                      </span>
                    </Tooltip>
                  )}

                  {/* Ambient Mixer Popover Trigger */}
                  <div className="relative">
                    <Tooltip content="Âm thanh nền (Ambient Mixer)">
                      <span>
                        <ConsoleUtilityButton
                          active={ambientOpen}
                          ariaLabel="Mở Ambient Mixer"
                          onClick={() => setAmbientOpen((v) => !v)}
                        >
                          <Sliders className="h-4 w-4" />
                        </ConsoleUtilityButton>
                      </span>
                    </Tooltip>

                    {/* Keep AmbientMixer mounted so Web Audio continues playing when popover closes */}
                    <div
                      className={cn(
                        'absolute bottom-full right-0 mb-3.5 w-[min(308px,calc(100vw-2rem))] sm:w-[460px] xl:w-[680px] z-40 transition-all duration-200 origin-bottom-right',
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
                      <span className="hidden sm:inline-flex">
                        <ConsoleUtilityButton
                          active={isPipOpen}
                          disabled={!isPipSupported}
                          ariaLabel={
                            isPipOpen ? 'Đóng Mini-Widget' : 'Mở Mini-Widget nổi trên màn hình'
                          }
                          onClick={onTogglePip}
                        >
                          <PictureInPicture2 className="h-4 w-4" />
                        </ConsoleUtilityButton>
                      </span>
                    </Tooltip>
                  )}

                  {/* Focus / Zen Mode Trigger */}
                  <Tooltip
                    content={
                      zenMode ? 'Thoát Focus Mode (Esc)' : 'Focus Mode (kèm phụ đề đồng bộ)'
                    }
                  >
                    <span className="hidden lg:inline-flex">
                      <ConsoleUtilityButton
                        active={zenMode}
                        ariaLabel={zenMode ? 'Thoát Focus Mode' : 'Bật Focus Mode'}
                        onClick={onToggleZenMode}
                      >
                        {zenMode ? (
                          <Minimize2 className="h-4 w-4" />
                        ) : (
                          <Maximize2 className="h-4 w-4" />
                        )}
                      </ConsoleUtilityButton>
                    </span>
                  </Tooltip>
                </div>
              </div>
            </div>
          </div>
          </div>
        </div>
      </div>

      {/* Right Column: Edge-Dissolving Synced Lyrics Panel in Focus Mode */}
      {showTwoColumnFocusLyrics && (
        <div className="relative z-10 w-full min-w-0">
          <FocusLyricsPanel
            currentTrack={currentTrack}
            currentTime={position}
            duration={displayDuration}
            canSeek={isHost}
            cinemaMode={isCinemaGlassActive}
            pickerOpen={lyricsPickerOpen}
            onPickerOpenChange={onLyricsPickerOpenChange}
            onSeek={handleSeek}
          />
        </div>
      )}
    </div>
  );
}
