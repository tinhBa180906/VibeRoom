import { useEffect, useRef, useState } from 'react';
import ReactPlayer from 'react-player';
import {
  Bookmark,
  Headphones,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Badge, Button, Slider, Tooltip } from '@/components/ui';
import { cn } from '@/lib/utils';
import { PlaybackState, RealtimeQueueItem } from '@/stores/roomStore';

export interface PlayerBarProps {
  currentTrack: RealtimeQueueItem | null;
  playbackState: PlaybackState;
  isHost: boolean;
  onHostSync: (trackId: string, status: 'PLAYING' | 'PAUSED', position: number) => void;
  onSkip: () => void;
  onResync: () => void;
  onTrackError: (queueItemId: string, errorCode: string | number) => void;
}

const SYNC_DRIFT_THRESHOLD_SEC = 1.5;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function PlayerBar({
  currentTrack,
  playbackState,
  isHost,
  onHostSync,
  onSkip,
  onResync,
  onTrackError,
}: PlayerBarProps) {
  const playerRef = useRef<HTMLVideoElement | null>(null);
  const seekDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(currentTrack?.durationSec ?? 0);
  const [volume, setVolume] = useState(75);
  const [saved, setSaved] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(isHost);

  const isPlaying = playbackState.status === 'PLAYING' && Boolean(currentTrack);
  const effectivePlaying = isPlaying && (isHost || audioUnlocked);

  // Clean up debounce timer on unmount
  useEffect(() => {
    return () => {
      if (seekDebounceRef.current) {
        clearTimeout(seekDebounceRef.current);
      }
    };
  }, []);

  // Drift-compensated sync for Listener (<= 1.5s)
  useEffect(() => {
    const el = playerRef.current;
    if (!el || !currentTrack) return;

    const targetPos =
      playbackState.status === 'PLAYING'
        ? playbackState.position + Math.max(0, (Date.now() - playbackState.serverTimestamp) / 1000)
        : playbackState.position;

    if (!isHost) {
      const current = Number.isFinite(el.currentTime) ? el.currentTime : 0;
      if (Math.abs(current - targetPos) > SYNC_DRIFT_THRESHOLD_SEC) {
        el.currentTime = targetPos;
      }
    }
  }, [playbackState, isHost, currentTrack]);

  const handleTogglePlay = () => {
    if (!isHost || !currentTrack) return;
    setAudioUnlocked(true);
    const currentPos = playerRef.current?.currentTime ?? position;
    const nextStatus = playbackState.status === 'PLAYING' ? 'PAUSED' : 'PLAYING';
    onHostSync(currentTrack.id, nextStatus, currentPos);
  };

  const handleSeek = (nextSec: number) => {
    if (!isHost || !currentTrack) return;
    setPosition(nextSec);
    if (playerRef.current) {
      playerRef.current.currentTime = nextSec;
    }

    if (seekDebounceRef.current) {
      clearTimeout(seekDebounceRef.current);
    }
    seekDebounceRef.current = setTimeout(() => {
      onHostSync(currentTrack.id, playbackState.status, nextSec);
    }, 250);
  };

  const handleResyncClick = () => {
    setAudioUnlocked(true);
    setSyncing(true);
    onResync();
    setTimeout(() => setSyncing(false), 600);
  };

  const handleUnlockAudio = () => {
    setAudioUnlocked(true);
    onResync();
  };

  const controlDisabledTip = 'Chỉ Chủ phòng mới có quyền điều khiển';
  const showAutoplayBanner = !isHost && !audioUnlocked && isPlaying;
  const displayDuration = duration > 0 ? duration : (currentTrack?.durationSec ?? 0);

  return (
    <div className="rounded-xl border border-border bg-surface/90 backdrop-blur-xl p-4 shadow-glass space-y-3">
      {/* Hidden/Compact ReactPlayer Engine (YouTube & SoundCloud) */}
      {currentTrack && (
        <div className="sr-only" aria-hidden="true">
          <ReactPlayer
            ref={playerRef}
            src={currentTrack.trackUrl}
            playing={effectivePlaying}
            volume={volume / 100}
            width={1}
            height={1}
            onReady={() => {
              const el = playerRef.current;
              if (!el) return;
              const targetPos =
                playbackState.status === 'PLAYING'
                  ? playbackState.position +
                    Math.max(0, (Date.now() - playbackState.serverTimestamp) / 1000)
                  : playbackState.position;
              if (targetPos > 0.5) {
                el.currentTime = targetPos;
              }
            }}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              if (Number.isFinite(el.currentTime)) {
                setPosition(el.currentTime);
              }
            }}
            onDurationChange={(e) => {
              const el = e.currentTarget;
              if (Number.isFinite(el.duration) && el.duration > 0) {
                setDuration(el.duration);
              }
            }}
            onEnded={() => {
              if (isHost) {
                onSkip();
              }
            }}
            onError={(e) => {
              if (isHost && currentTrack) {
                const mediaErr = e.currentTarget?.error?.code ?? 'MEDIA_ERROR';
                onTrackError(currentTrack.id, mediaErr);
              }
            }}
          />
        </div>
      )}

      {/* Browser Autoplay Policy Activation Banner */}
      {showAutoplayBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/15 px-3 py-2">
          <div className="flex items-center gap-2 text-xs text-text-primary">
            <Headphones className="h-4 w-4 text-primary-hover shrink-0" />
            <span>Trình duyệt đang chặn tự phát âm thanh. Nhấn để bắt đầu nghe &amp; đồng bộ!</span>
          </div>
          <Button variant="primary" size="sm" onClick={handleUnlockAudio} className="h-7 text-xs">
            Bắt đầu nghe &amp; đồng bộ
          </Button>
        </div>
      )}

      {/* Top Info & Sync Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Badge variant="primary" className="text-[10px]">
              {currentTrack?.sourceType ?? 'IDLE'}
            </Badge>
            <Badge variant={isPlaying ? 'success' : 'outline'} className="text-[10px]">
              {isPlaying ? '● Đang đồng bộ' : '○ Tạm dừng'}
            </Badge>
          </div>
          <h2 className="mt-1 truncate text-sm font-semibold text-text-primary">
            {currentTrack?.trackTitle ?? 'Chưa có bài hát nào trong hàng chờ'}
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          {!isHost && (
            <Tooltip content="Đồng bộ lại vị trí phát theo Host">
              <Button variant="outline" size="sm" onClick={handleResyncClick} className="h-8 text-xs">
                <RefreshCw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />
                Re-sync
              </Button>
            </Tooltip>
          )}
          <Button
            variant={saved ? 'secondary' : 'ghost'}
            size="sm"
            disabled={!currentTrack}
            onClick={() => setSaved((v) => !v)}
            className={cn('h-8 text-xs', saved && 'text-accent border-accent/40')}
          >
            <Bookmark className={cn('h-3.5 w-3.5', saved && 'fill-accent text-accent')} />
            {saved ? 'Đã lưu' : 'Lưu bài'}
          </Button>
        </div>
      </div>

      {/* Seek Bar */}
      <div className="flex items-center gap-3">
        <span className="font-mono text-[11px] text-text-muted w-10 text-right">
          {formatTime(position)}
        </span>
        <Tooltip content={isHost ? 'Tua thời gian phát' : controlDisabledTip} className="flex-1">
          <Slider
            value={Math.min(position, displayDuration || 1)}
            min={0}
            max={displayDuration || 1}
            disabled={!isHost || !currentTrack}
            onChange={handleSeek}
            ariaLabel="Thanh tiến trình bài hát"
          />
        </Tooltip>
        <span className="font-mono text-[11px] text-text-muted w-10">
          {formatTime(displayDuration)}
        </span>
      </div>

      {/* Playback & Volume Controls */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Tooltip content={isHost ? (isPlaying ? 'Tạm dừng' : 'Phát nhạc') : controlDisabledTip}>
            <Button
              variant="primary"
              size="icon"
              disabled={!isHost || !currentTrack}
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
              className="h-10 w-10"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </Button>
          </Tooltip>

          <Tooltip content={isHost ? 'Chuyển bài tiếp theo' : controlDisabledTip}>
            <Button
              variant="secondary"
              size="icon"
              disabled={!isHost || !currentTrack}
              onClick={onSkip}
              aria-label="Bài tiếp theo"
              className="h-9 w-9 rounded-full"
            >
              <SkipForward className="h-4 w-4" />
            </Button>
          </Tooltip>
        </div>

        {/* Master Volume */}
        <div className="flex items-center gap-2 w-40">
          <button
            type="button"
            onClick={() => setVolume((v) => (v > 0 ? 0 : 75))}
            aria-label={volume === 0 ? 'Bật âm lượng' : 'Tắt âm lượng'}
            className="text-text-muted hover:text-text-primary cursor-pointer"
          >
            {volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <Slider
            value={volume}
            min={0}
            max={100}
            onChange={setVolume}
            ariaLabel="Âm lượng trình phát"
          />
          <span className="font-mono text-[11px] text-text-muted w-8 text-right">{volume}%</span>
        </div>
      </div>
    </div>
  );
}
