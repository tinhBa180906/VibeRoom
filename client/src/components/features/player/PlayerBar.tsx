import { useState } from 'react';
import {
  Bookmark,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Badge, Button, Slider, Tooltip } from '@/components/ui';
import { cn } from '@/lib/utils';

export interface PlayerBarProps {
  trackTitle: string;
  sourceType: 'YOUTUBE' | 'SOUNDCLOUD' | 'PRESET';
  isHost: boolean;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSkip: () => void;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function PlayerBar({
  trackTitle,
  sourceType,
  isHost,
  isPlaying,
  onTogglePlay,
  onSkip,
}: PlayerBarProps) {
  const [position, setPosition] = useState(74);
  const duration = 214;
  const [volume, setVolume] = useState(75);
  const [saved, setSaved] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const handleResync = () => {
    setSyncing(true);
    setTimeout(() => setSyncing(false), 600);
  };

  const controlDisabledTip = 'Chỉ Chủ phòng mới có quyền điều khiển';

  return (
    <div className="rounded-xl border border-border bg-surface/90 backdrop-blur-xl p-4 shadow-glass space-y-3">
      {/* Top Info & Sync Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Badge variant="primary" className="text-[10px]">
              {sourceType}
            </Badge>
            <Badge variant="success" className="text-[10px]">
              ● Đã đồng bộ
            </Badge>
          </div>
          <h2 className="mt-1 truncate text-sm font-semibold text-text-primary">{trackTitle}</h2>
        </div>

        <div className="flex items-center gap-1.5">
          {!isHost && (
            <Tooltip content="Đồng bộ lại vị trí phát theo Host">
              <Button variant="outline" size="sm" onClick={handleResync} className="h-8 text-xs">
                <RefreshCw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />
                Re-sync
              </Button>
            </Tooltip>
          )}
          <Button
            variant={saved ? 'secondary' : 'ghost'}
            size="sm"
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
        <Tooltip
          content={isHost ? 'Tua thời gian phát' : controlDisabledTip}
          className="flex-1"
        >
          <Slider
            value={position}
            min={0}
            max={duration}
            disabled={!isHost}
            onChange={setPosition}
            ariaLabel="Thanh tiến trình bài hát"
          />
        </Tooltip>
        <span className="font-mono text-[11px] text-text-muted w-10">
          {formatTime(duration)}
        </span>
      </div>

      {/* Playback & Volume Controls */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Tooltip content={isHost ? (isPlaying ? 'Tạm dừng' : 'Phát nhạc') : controlDisabledTip}>
            <Button
              variant="primary"
              size="icon"
              disabled={!isHost}
              onClick={onTogglePlay}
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
              disabled={!isHost}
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
