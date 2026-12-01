import { useNavigate } from 'react-router-dom';
import { Globe, Headphones, Lock, Radio, Users } from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui';
import { cn } from '@/lib/utils';
import { getRoomThemeGradient, RoomSummary } from '@/services/room.service';

export interface RoomCardProps {
  room: RoomSummary;
}

export function RoomCard({ room }: RoomCardProps) {
  const navigate = useNavigate();

  return (
    <Card
      onClick={() => navigate(`/room/${room.roomCode}`)}
      className={cn(
        'group relative overflow-hidden rounded-2xl border-white/[0.07] bg-white/[0.03] backdrop-blur-xl cursor-pointer transition-all duration-300',
        'hover:border-white/20 hover:bg-white/[0.05] hover:-translate-y-0.5 hover:shadow-[0_16px_48px_rgba(0,0,0,0.45)]',
      )}
    >
      <div
        className={cn(
          'relative h-28 w-full bg-gradient-to-br p-4 flex flex-col justify-between',
          getRoomThemeGradient(room.themeId),
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <Badge
            variant="outline"
            className="border-white/15 bg-black/30 backdrop-blur-md text-white/90"
          >
            {room.genreTag}
          </Badge>
          {room.isPrivate ? (
            <Badge variant="accent" className="backdrop-blur-md">
              <Lock className="h-3 w-3" />
              Riêng tư
            </Badge>
          ) : (
            <Badge variant="success" className="backdrop-blur-md">
              <Globe className="h-3 w-3" />
              Công khai
            </Badge>
          )}
        </div>

        <div className="flex items-center justify-between text-xs text-white/80">
          <span className="truncate font-medium">@{room.host.username}</span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] bg-black/40 backdrop-blur-md px-2.5 py-0.5 rounded-full ring-1 ring-white/10">
            <Users className="h-3 w-3 text-primary-hover" />
            {room.participantCount}/{room.maxParticipants}
          </span>
        </div>
      </div>

      <div className="p-4 space-y-3.5">
        <div>
          <h3 className="truncate text-base font-semibold tracking-tight text-white group-hover:text-primary-hover transition-colors">
            {room.title}
          </h3>
          <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-white/50">
            <Radio className="h-3.5 w-3.5 shrink-0 text-accent" />
            <span className="truncate">Đang hoạt động • Sẵn sàng đồng bộ</span>
          </p>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
          <span className="font-mono text-[11px] text-white/40">#{room.roomCode}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/room/${room.roomCode}`);
            }}
            className="h-8 rounded-full px-3.5 text-xs bg-white/[0.07] border-white/10 hover:bg-primary hover:text-white hover:border-primary"
          >
            <Headphones className="h-3.5 w-3.5" />
            Tham gia
          </Button>
        </div>
      </div>
    </Card>
  );
}
