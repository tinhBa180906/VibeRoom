import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Compass,
  Headphones,
  LogIn,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Radio,
  Sparkles,
} from 'lucide-react';
import { Avatar, Badge, Button, Input } from '@/components/ui';
import { cn } from '@/lib/utils';
import { MOCK_CURRENT_USER, MOCK_FRIENDS } from '@/utils/mockData';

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
  const [statusNote, setStatusNote] = useState(MOCK_CURRENT_USER.statusNote ?? '');

  const navItems = [
    { label: 'Khám phá phòng', to: '/', icon: Compass },
    { label: 'Phòng của tôi', to: '/room/MIDNIGHT-01', icon: Radio },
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
            onClick={onOpenCreateRoom}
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
          <div className="flex items-center gap-2.5">
            <Avatar name={MOCK_CURRENT_USER.displayName} status="listening" size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-text-primary">
                {MOCK_CURRENT_USER.displayName}
              </p>
              <p className="truncate text-[11px] text-text-muted">@{MOCK_CURRENT_USER.username}</p>
            </div>
            <Badge variant="primary" className="text-[10px] px-1.5 py-0">
              24h
            </Badge>
          </div>
          <div className="relative">
            <Input
              value={statusNote}
              maxLength={60}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Ghi chú trạng thái (tối đa 60 ký tự)..."
              aria-label="Ghi chú trạng thái 24h"
              className="h-8 text-xs bg-background/60 pr-8"
            />
            <Sparkles className="pointer-events-none absolute right-2.5 top-2 h-3.5 w-3.5 text-accent" />
          </div>
        </div>
      )}

      {/* Online Friends / Live Feed */}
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

      {/* Footer Auth Link */}
      <div className="border-t border-border p-3">
        <Link
          to="/auth"
          className={cn(
            'flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-text-secondary hover:bg-glass-hover hover:text-text-primary transition-colors',
            collapsed && 'justify-center px-0',
          )}
        >
          <LogIn className="h-4 w-4 shrink-0 text-accent" />
          {!collapsed && <span>Đăng nhập / Tài khoản</span>}
        </Link>
      </div>
    </aside>
  );
}
