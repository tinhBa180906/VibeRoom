import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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
  Sparkles,
} from 'lucide-react';
import { Avatar, Badge, Button, Input } from '@/components/ui';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { MOCK_FRIENDS } from '@/utils/mockData';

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

  const statusNote = draftStatus ?? user?.statusNote ?? '';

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
    { label: 'Nhạc đã lưu', to: '/?tab=saved', icon: Bookmark },
  ];

  return (
    <aside
      className={cn(
        'flex h-full flex-col border-r border-border bg-surface/95 backdrop-blur-xl transition-all duration-200',
        collapsed ? 'w-[72px]' : 'w-[260px]',
        className,
      )}
    >
      {/* Brand Header */}
      <div className="flex h-14 items-center justify-between border-b border-border px-3.5">
        <Link to="/" className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/20 border border-primary/40 text-primary-hover shadow-glow-primary">
            <Headphones className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="leading-tight">
              <span className="block text-sm font-bold tracking-tight text-text-primary">
                VibeRoom
              </span>
              <span className="block text-[10px] font-medium text-text-muted">
                Midnight Lo-fi Space
              </span>
            </div>
          )}
        </Link>
        {onToggleCollapse && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Mở rộng sidebar' : 'Thu gọn sidebar'}
            className="h-8 w-8 text-text-muted"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </Button>
        )}
      </div>

      {/* Primary Navigation */}
      <div className="p-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            item.to === '/'
              ? location.pathname === '/' && !location.search.includes('saved')
              : location.pathname + location.search === item.to;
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
            variant="primary"
            size={collapsed ? 'icon' : 'md'}
            onClick={() => {
              if (!isAuthenticated) {
                navigate('/auth');
                return;
              }
              onOpenCreateRoom();
            }}
            className={cn('mt-2 w-full', collapsed && 'mx-auto flex')}
            title="Tạo phòng mới"
          >
            <Plus className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Tạo phòng mới</span>}
          </Button>
        )}
      </div>

      {/* Personal 24h Status Card */}
      {!collapsed && (
        <div className="mx-3 mb-3 rounded-lg border border-border bg-glass p-3 space-y-2">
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
              <Button variant="secondary" size="sm" onClick={() => navigate('/auth')} className="w-full">
                <LogIn className="h-3.5 w-3.5" />
                Đăng nhập ngay
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Online Friends / Live Feed (Socket.IO realtime friend presence will connect in Phase 5.2) */}
      <div className="flex-1 min-h-0 flex flex-col border-t border-border px-3 pt-3">
        {!collapsed && (
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-subtle">
              Bạn bè đang online
            </span>
            <span className="font-mono text-[11px] text-text-muted">
              {MOCK_FRIENDS.filter((f) => f.status !== 'offline').length}
            </span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-1.5 pb-3">
          {MOCK_FRIENDS.map((friend) => (
            <div
              key={friend.id}
              className={cn(
                'group flex items-center gap-2.5 rounded-lg p-2 transition-colors hover:bg-glass',
                collapsed && 'justify-center',
              )}
              title={
                friend.currentRoomTitle
                  ? `${friend.displayName} — ${friend.currentRoomTitle}`
                  : friend.displayName
              }
            >
              <Avatar name={friend.displayName} status={friend.status} size="sm" />
              {!collapsed && (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-text-primary">
                      {friend.displayName}
                    </p>
                    <p className="truncate text-[11px] text-text-muted">
                      {friend.currentTrack ?? friend.statusNote ?? 'Đang ngoại tuyến'}
                    </p>
                  </div>
                  {friend.currentRoomCode && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate(`/room/${friend.currentRoomCode}`)}
                      className="h-7 px-2 text-[11px] text-primary-hover hover:bg-primary/15 shrink-0"
                    >
                      Vào
                    </Button>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Footer Auth Action */}
      <div className="border-t border-border p-3">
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
  );
}
