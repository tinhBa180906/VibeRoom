import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bookmark,
  Check,
  Compass,
  Headphones,
  Loader2,
  LogIn,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Shield,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { FriendsModal } from '@/components/features/social/FriendsModal';
import { Avatar, Badge, Button, Input, Tooltip } from '@/components/ui';
import { cn } from '@/lib/utils';
import { friendService } from '@/services/friend.service';
import { useAuthStore } from '@/stores/authStore';

export interface SidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onOpenCreateRoom?: () => void;
  className?: string;
}

export function Sidebar({
  collapsed = false,
  onToggleCollapse,
  onOpenCreateRoom,
  className,
}: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated, logout, updateStatusNote } = useAuthStore();

  const [draftStatus, setDraftStatus] = useState<string | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusSaved, setStatusSaved] = useState(false);
  const [friendsModalOpen, setFriendsModalOpen] = useState(false);

  const statusNote = draftStatus ?? user?.statusNote ?? '';

  const { data: friendsOverview } = useQuery({
    queryKey: ['friends'],
    queryFn: () => friendService.getFriendsOverview(),
    enabled: isAuthenticated,
    refetchInterval: 30_000,
  });

  const friends = friendsOverview?.friends ?? [];
  const incomingCount = friendsOverview?.incomingRequests.length ?? 0;

  const handleSaveStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) return;
    setSavingStatus(true);
    try {
      await updateStatusNote(statusNote.trim() || null);
      setDraftStatus(null);
      setStatusSaved(true);
      setTimeout(() => setStatusSaved(false), 1500);
    } finally {
      setSavingStatus(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/auth');
  };

  const navItems = [
    { label: 'Khám phá phòng', to: '/', icon: Compass },
    { label: 'Nhạc đã lưu', to: '/saved', icon: Bookmark },
    ...(user?.role === 'ADMIN' ? [{ label: 'Quản trị', to: '/admin', icon: Shield }] : []),
  ];

  return (
    <>
      <aside
        className={cn(
          'flex h-full flex-col border-r border-white/[0.07] bg-[#0c0e16]/85 backdrop-blur-2xl transition-all duration-200',
          collapsed ? 'w-[72px]' : 'w-[260px]',
          className,
        )}
      >
        {/* Brand Header — Zero-overlap collapsed switcher */}
        <div
          className={cn(
            'flex h-14 shrink-0 items-center border-b border-white/[0.06]',
            collapsed ? 'justify-center px-2' : 'justify-between px-4',
          )}
        >
          {collapsed ? (
            onToggleCollapse ? (
              <Tooltip side="right" content="Mở rộng thanh bên">
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  aria-label="Mở rộng thanh bên"
                  className="group/brand relative flex h-9 w-9 items-center justify-center rounded-xl border border-primary/35 bg-primary/15 text-primary-hover shadow-glow-primary transition-all duration-200 hover:border-white/25 hover:bg-white/[0.1] hover:text-white cursor-pointer"
                >
                  <Headphones className="h-5 w-5 transition-all duration-200 group-hover/brand:scale-75 group-hover/brand:opacity-0 group-focus-visible/brand:scale-75 group-focus-visible/brand:opacity-0" />
                  <PanelLeftOpen className="absolute h-4 w-4 scale-75 opacity-0 transition-all duration-200 group-hover/brand:scale-100 group-hover/brand:opacity-100 group-focus-visible/brand:scale-100 group-focus-visible/brand:opacity-100" />
                </button>
              </Tooltip>
            ) : (
              <Link
                to="/"
                aria-label="Về trang chủ VibeRoom"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/20 border border-primary/40 text-primary-hover shadow-glow-primary"
              >
                <Headphones className="h-5 w-5" />
              </Link>
            )
          ) : (
            <>
              <Link to="/" className="flex items-center gap-2.5 overflow-hidden min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/20 border border-primary/40 text-primary-hover shadow-glow-primary">
                  <Headphones className="h-5 w-5" />
                </div>
                <div className="leading-tight min-w-0">
                  <span className="block truncate text-sm font-bold tracking-tight text-text-primary">
                    VibeRoom
                  </span>
                  <span className="block truncate text-[10px] font-medium text-text-muted">
                    Midnight Lo-fi Space
                  </span>
                </div>
              </Link>
              {onToggleCollapse && (
                <Tooltip side="bottom" content="Thu gọn thanh bên">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={onToggleCollapse}
                    aria-label="Thu gọn sidebar"
                    className="h-8 w-8 shrink-0 text-text-muted hover:text-white"
                  >
                    <PanelLeftClose className="h-4 w-4" />
                  </Button>
                </Tooltip>
              )}
            </>
          )}
        </div>

        {/* Primary Navigation */}
        <div className="p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.label}
                to={item.to}
                title={collapsed ? item.label : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150',
                  active
                    ? 'bg-primary/15 text-text-primary border border-primary/30'
                    : 'text-text-muted hover:bg-glass-hover hover:text-text-primary',
                  collapsed && 'justify-center px-0',
                )}
              >
                <Icon className={cn('h-4 w-4 shrink-0', active && 'text-primary-hover')} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}

          {onOpenCreateRoom && (
            <Button
              variant="ghost"
              size={collapsed ? 'icon' : 'md'}
              onClick={() => {
                if (!isAuthenticated) {
                  navigate('/auth');
                  return;
                }
                onOpenCreateRoom();
              }}
              className={cn(
                'mt-2 w-full bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/[0.12] shadow-none',
                collapsed && 'mx-auto flex',
              )}
              title="Tạo phòng mới"
            >
              <Plus className="h-4 w-4 shrink-0 text-primary-hover" />
              {!collapsed && <span>Tạo phòng mới</span>}
            </Button>
          )}
        </div>

        {/* Personal 24h Status Card */}
        {!collapsed && (
          <div className="mx-3 mb-3 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 space-y-2.5">
            {isAuthenticated && user ? (
              <>
                <div className="flex items-center gap-2.5">
                  <Avatar
                    src={user.avatarUrl ?? undefined}
                    name={user.username}
                    status="online"
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-text-primary">
                      {user.username}
                    </p>
                    <p className="truncate text-[11px] text-text-muted">{user.email}</p>
                  </div>
                  <Badge variant="primary" className="text-[10px] px-1.5 py-0">
                    24h
                  </Badge>
                </div>
                <form onSubmit={handleSaveStatus} className="relative flex items-center gap-1.5">
                  <Input
                    value={statusNote}
                    maxLength={60}
                    onChange={(e) => setDraftStatus(e.target.value)}
                    placeholder="Ghi chú 24h (Enter để lưu)..."
                    aria-label="Ghi chú trạng thái 24h"
                    className="h-8 text-xs bg-background/60 pr-7"
                  />
                  <button
                    type="submit"
                    disabled={savingStatus}
                    aria-label="Lưu trạng thái"
                    className="absolute right-2 text-accent hover:text-accent-hover cursor-pointer disabled:opacity-50"
                  >
                    {savingStatus ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : statusSaved ? (
                      <Check className="h-3.5 w-3.5 text-success" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                  </button>
                </form>
              </>
            ) : (
              <div className="space-y-2 text-center">
                <p className="text-xs text-text-muted">
                  Đăng nhập để tạo phòng và lưu trạng thái 24h.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => navigate('/auth')}
                  className="w-full"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Đăng nhập ngay
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Real Friends & Public Room Presence */}
        <div className="flex-1 min-h-0 flex flex-col border-t border-white/[0.06] px-3 pt-3">
          {!collapsed ? (
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-text-subtle">
                Bạn bè ({friends.length})
              </span>
              {isAuthenticated && (
                <button
                  type="button"
                  onClick={() => setFriendsModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-primary-hover hover:bg-primary/15 transition-colors cursor-pointer"
                  title="Tìm & quản lý bạn bè"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {incomingCount > 0 && (
                    <span className="rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-foreground">
                      {incomingCount}
                    </span>
                  )}
                </button>
              )}
            </div>
          ) : (
            isAuthenticated && (
              <button
                type="button"
                onClick={() => setFriendsModalOpen(true)}
                title="Quản lý bạn bè"
                className="relative mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-glass-hover hover:text-text-primary cursor-pointer"
              >
                <UserPlus className="h-4 w-4" />
                {incomingCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent" />
                )}
              </button>
            )
          )}

          <div className="flex-1 overflow-y-auto space-y-1.5 pb-3">
            {!isAuthenticated ? (
              !collapsed && (
                <p className="px-1 text-[11px] text-text-subtle">
                  Đăng nhập để xem bạn bè và phòng công khai họ đang nghe.
                </p>
              )
            ) : friends.length === 0 ? (
              !collapsed && (
                <div className="rounded-lg border border-dashed border-border p-3 text-center space-y-1.5">
                  <p className="text-[11px] text-text-muted">Chưa có bạn bè nào.</p>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setFriendsModalOpen(true)}
                    className="h-7 text-[11px] text-primary-hover"
                  >
                    <UserPlus className="h-3 w-3" />
                    Tìm bạn ngay
                  </Button>
                </div>
              )
            ) : (
              friends.map((friend) => (
                <div
                  key={friend.friendshipId}
                  className={cn(
                    'group flex items-center gap-2.5 rounded-lg p-2 transition-colors hover:bg-glass',
                    collapsed && 'justify-center',
                  )}
                  title={
                    friend.currentRoom
                      ? `@${friend.username} — ${friend.currentRoom.title}`
                      : `@${friend.username}`
                  }
                >
                  <Avatar
                    src={friend.avatarUrl ?? undefined}
                    name={friend.username}
                    status={friend.currentRoom ? 'listening' : 'online'}
                    size="sm"
                  />
                  {!collapsed && (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-text-primary">
                          @{friend.username}
                        </p>
                        <p className="truncate text-[11px] text-text-muted">
                          {friend.currentRoom
                            ? `🎵 ${friend.currentRoom.title}`
                            : (friend.statusNote ?? 'Đang trực tuyến')}
                        </p>
                      </div>
                      {friend.currentRoom && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate(`/room/${friend.currentRoom!.roomCode}`)}
                          className="h-7 px-2 text-[11px] text-primary-hover hover:bg-primary/15 shrink-0"
                        >
                          Vào
                        </Button>
                      )}
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Footer Auth Action */}
        <div className="border-t border-white/[0.06] p-3">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={handleLogout}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-text-secondary hover:bg-danger/15 hover:text-danger transition-colors cursor-pointer',
                collapsed && 'justify-center px-0',
              )}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Đăng xuất</span>}
            </button>
          ) : (
            <Link
              to="/auth"
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-text-secondary hover:bg-glass-hover hover:text-text-primary transition-colors',
                collapsed && 'justify-center px-0',
              )}
            >
              <LogIn className="h-4 w-4 shrink-0 text-accent" />
              {!collapsed && <span>Đăng nhập / Đăng ký</span>}
            </Link>
          )}
        </div>
      </aside>

      <FriendsModal open={friendsModalOpen} onOpenChange={setFriendsModalOpen} />
    </>
  );
}
