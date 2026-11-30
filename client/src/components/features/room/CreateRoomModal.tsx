import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Globe, Loader2, Lock, Sparkles } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import { getApiErrorMessage } from '@/services/api';
import { roomService } from '@/services/room.service';
import { RoomGenre } from '@/types/ui';

export interface CreateRoomModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const GENRES: RoomGenre[] = ['Lo-fi', 'Indie', 'Chillhop', 'Acoustic', 'Deep Focus'];

const THEMES = [
  { id: 'midnight-rain', label: 'Mưa đêm' },
  { id: 'saigon-night', label: 'Đêm Sài Gòn' },
  { id: 'focus-blue', label: 'Deep Focus' },
  { id: 'dalat-campfire', label: 'Lửa trại' },
  { id: 'cafe-jazz', label: 'Quán cà phê' },
];

export function CreateRoomModal({ open, onOpenChange }: CreateRoomModalProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState<RoomGenre>('Lo-fi');
  const [themeId, setThemeId] = useState('midnight-rain');
  const [isPrivate, setIsPrivate] = useState(false);

  const createMutation = useMutation({
    mutationFn: () =>
      roomService.createRoom({
        title: title.trim(),
        genreTag: genre,
        themeId,
        isPrivate,
      }),
    onSuccess: (createdRoom) => {
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
      setTitle('');
      onOpenChange(false);
      navigate(`/room/${createdRoom.roomCode}`);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onClose={() => onOpenChange(false)}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary-hover" />
            Tạo phòng nghe nhạc mới
          </DialogTitle>
          <DialogDescription>
            Khởi tạo không gian đồng bộ thời gian thực và mời bạn bè cùng thư giãn.
          </DialogDescription>
        </DialogHeader>

        {createMutation.isError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-xs text-danger"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{getApiErrorMessage(createMutation.error)}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="room-title" className="block text-xs font-medium text-text-secondary">
              Tên phòng (3 – 50 ký tự)
            </label>
            <Input
              id="room-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              minLength={3}
              maxLength={50}
              required
              placeholder="Ví dụ: Đêm mưa Sài Gòn & Lo-fi"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-text-secondary">Thể loại chủ đạo</span>
            <div className="flex flex-wrap gap-1.5">
              {GENRES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setGenre(item)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                    genre === item
                      ? 'bg-primary/20 border-primary text-primary-hover'
                      : 'bg-surface-elevated border-border text-text-muted hover:text-text-primary',
                  )}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-text-secondary">Chủ đề không gian</span>
            <div className="flex flex-wrap gap-1.5">
              {THEMES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setThemeId(item.id)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                    themeId === item.id
                      ? 'bg-accent/15 border-accent text-accent-hover'
                      : 'bg-surface-elevated border-border text-text-muted hover:text-text-primary',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-text-secondary">Chế độ phòng</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsPrivate(false)}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-lg border p-2.5 text-xs font-medium transition-colors cursor-pointer',
                  !isPrivate
                    ? 'bg-primary/15 border-primary text-text-primary'
                    : 'bg-surface-elevated border-border text-text-muted',
                )}
              >
                <Globe className="h-4 w-4 text-success" />
                Công khai (Public)
              </button>
              <button
                type="button"
                onClick={() => setIsPrivate(true)}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-lg border p-2.5 text-xs font-medium transition-colors cursor-pointer',
                  isPrivate
                    ? 'bg-accent/15 border-accent text-text-primary'
                    : 'bg-surface-elevated border-border text-text-muted',
                )}
              >
                <Lock className="h-4 w-4 text-accent" />
                Riêng tư (Private)
              </button>
            </div>
            {isPrivate && (
              <p className="text-[11px] text-text-muted">
                Hệ thống sẽ tự động sinh mã mời bảo mật sau khi tạo phòng.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" disabled={createMutation.isPending}>
              {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Tạo phòng ngay
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
