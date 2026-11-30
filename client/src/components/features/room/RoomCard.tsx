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
        'group relative overflow-hidden cursor-pointer transition-all duration-200',
        'hover:border-border-accent hover:-translate-y-0.5 hover:shadow-glow-primary',
      )}
    >
      <div
        className={cn(
          'relative h-24 w-full bg-gradient-to-br p-4 flex flex-col justify-between',
          getRoomThemeGradient(room.themeId),
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <Badge variant="primary">{room.genreTag}</Badge>
          {room.isPrivate ? (
            <Badge variant="accent">
              <Lock className="h-3 w-3" />
              Riêng tư
            </Badge>
          ) : (
            <Badge variant="success">
              <Globe className="h-3 w-3" />
              Công khai
            </Badge>
          )}
        </div>

        <div className="flex items-center justify-between text-xs text-text-secondary">
          <span className="truncate font-medium">Host: @{room.host.username}</span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] bg-black/35 px-2 py-0.5 rounded-full">
            <Users className="h-3 w-3 text-primary-hover" />
            {room.participantCount}/{room.maxParticipants}
          </span>
        </div>
      </div>

      <div className="p-4 space-y-3">
        <div>
          <h3 className="truncate text-sm font-semibold text-text-primary group-hover:text-primary-hover transition-colors">
            {room.title}
          </h3>
          <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-text-muted">
            <Radio className="h-3.5 w-3.5 shrink-0 text-accent" />
            <span className="truncate">Đang hoạt động • Sẵn sàng đồng bộ</span>
          </p>
        </div>

        <div className="flex items-center justify-between pt-1 border-t border-border">
          <span className="font-mono text-[11px] text-text-subtle">#{room.roomCode}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/room/${room.roomCode}`);
            }}
            className="h-7 px-3 text-xs group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary"
          >
            <Headphones className="h-3.5 w-3.5" />
            Tham gia
          </Button>
        </div>
      </div>
    </Card>
  );
}
