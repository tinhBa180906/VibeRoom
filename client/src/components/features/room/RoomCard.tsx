import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Disc3, Globe, Headphones, Lock, Radio, Users } from 'lucide-react';
import { Card } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  getGenreGradientStyle,
  resolveTrackArtworkUrl,
  RoomSummary,
} from '@/services/room.service';

export interface RoomCardProps {
  room: RoomSummary;
}

export function RoomCard({ room }: RoomCardProps) {
  const navigate = useNavigate();
  const currentTrack = room.currentTrack ?? null;
  const rawThumb = currentTrack
    ? resolveTrackArtworkUrl(currentTrack.thumbnailUrl, currentTrack.trackUrl)
    : null;

  const [fallbackOverride, setFallbackOverride] = useState<{
    raw: string;
    resolved: string | null;
  } | null>(null);

  const displayThumb =
    rawThumb && fallbackOverride?.raw === rawThumb ? fallbackOverride.resolved : rawThumb;

  const handleThumbError = () => {
    if (!rawThumb || !displayThumb) return;
    if (displayThumb.includes('/maxresdefault.jpg')) {
      setFallbackOverride({
        raw: rawThumb,
        resolved: displayThumb.replace('/maxresdefault.jpg', '/hqdefault.jpg'),
      });
    } else {
      setFallbackOverride({ raw: rawThumb, resolved: null });
    }
  };

  const handleThumbLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (!rawThumb || !displayThumb) return;
    if (
      displayThumb.includes('/maxresdefault.jpg') &&
      e.currentTarget.naturalWidth > 0 &&
      e.currentTarget.naturalWidth <= 120
    ) {
      setFallbackOverride({
        raw: rawThumb,
        resolved: displayThumb.replace('/maxresdefault.jpg', '/hqdefault.jpg'),
      });
    }
  };

  const genreStyle = getGenreGradientStyle(room.genreTag);

  return (
    <Card
      onClick={() => navigate(`/room/${room.roomCode}`)}
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025] backdrop-blur-xl cursor-pointer transition-all duration-300',
        'hover:border-white/20 hover:bg-white/[0.045] hover:-translate-y-0.5 hover:shadow-[0_20px_50px_rgba(0,0,0,0.5)]',
      )}
    >
      {/* 16:9 Live Cover / Genre Ambient Mesh */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0a0c14]">
        {displayThumb ? (
          <>
            <img
              src={displayThumb}
              alt={currentTrack?.title ?? room.title}
              loading="lazy"
              onError={handleThumbError}
              onLoad={handleThumbLoad}
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090b12] via-black/30 to-black/20" />
          </>
        ) : (
          <div
            className={cn(
              'absolute inset-0 bg-gradient-to-br transition-transform duration-500 ease-out group-hover:scale-105',
              genreStyle.gradient,
            )}
          >
            <div
              className={cn(
                'pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full blur-3xl',
                genreStyle.orbClass,
              )}
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.14]">
              <Disc3 className="h-16 w-16 text-white" />
            </div>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090b12]/90 via-transparent to-transparent" />
          </div>
        )}

        {/* Cover Overlay Badges */}
        <div className="relative z-10 flex h-full flex-col justify-between p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full border border-white/10 bg-black/45 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-md">
              {room.genreTag}
            </span>

            {room.isPrivate ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/45 px-2.5 py-0.5 text-[11px] font-medium text-amber-200/90 backdrop-blur-md">
                <Lock className="h-3 w-3 text-amber-300" />
                Riêng tư
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/45 px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 backdrop-blur-md">
                <Globe className="h-3 w-3 text-emerald-400" />
                Công khai
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium text-white/85 drop-shadow-sm">
              @{room.host.username}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-black/45 px-2.5 py-0.5 font-mono text-[11px] text-white/90 backdrop-blur-md">
              <Users className="h-3 w-3 text-zinc-300" />
              {room.participantCount}/{room.maxParticipants}
            </span>
          </div>
        </div>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between p-4 space-y-3.5">
        <div className="space-y-1.5 min-w-0">
          <h3 className="truncate text-[15px] font-semibold tracking-tight text-zinc-100 group-hover:text-white transition-colors">
            {room.title}
          </h3>

          {currentTrack ? (
            <div className="flex items-center gap-2 min-w-0 text-xs text-zinc-400">
              <span
                aria-hidden="true"
                className="inline-flex h-3 items-end gap-[2px] shrink-0"
              >
                <span
                  className={cn(
                    'w-[2.5px] rounded-full bg-emerald-400',
                    currentTrack.isPlaying ? 'h-3 animate-eq-bar' : 'h-1.5 opacity-60',
                  )}
                />
                <span
                  style={{ animationDelay: '0.2s' }}
                  className={cn(
                    'w-[2.5px] rounded-full bg-emerald-400',
                    currentTrack.isPlaying ? 'h-2.5 animate-eq-bar' : 'h-2 opacity-60',
                  )}
                />
                <span
                  style={{ animationDelay: '0.4s' }}
                  className={cn(
                    'w-[2.5px] rounded-full bg-emerald-400',
                    currentTrack.isPlaying ? 'h-3 animate-eq-bar' : 'h-1 opacity-60',
                  )}
                />
              </span>
              <p className="truncate">
                <span className="text-zinc-500">Đang phát: </span>
                <span className="font-medium text-zinc-200">{currentTrack.title}</span>
              </p>
            </div>
          ) : (
            <p className="flex items-center gap-1.5 truncate text-xs text-zinc-500">
              <Radio className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              <span className="truncate">Sẵn sàng đồng bộ</span>
            </p>
          )}
        </div>

        <div className="flex items-center justify-between pt-2.5 border-t border-white/[0.06]">
          <span className="font-mono text-[11px] text-zinc-500">#{room.roomCode}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/room/${room.roomCode}`);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3.5 text-xs font-medium text-zinc-200 transition-all hover:border-white hover:bg-white hover:text-zinc-950 cursor-pointer"
          >
            <Headphones className="h-3.5 w-3.5" />
            Tham gia
          </button>
        </div>
      </div>
    </Card>
  );
}
