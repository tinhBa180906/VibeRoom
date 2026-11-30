import * as React from 'react';
import { Disc3, ListMusic, Menu, MessageSquare, Users, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { Sidebar } from './Sidebar';

export interface RoomLayoutProps {
  mainStage: React.ReactNode;
  collaborationPanel: React.ReactNode;
  zenMode?: boolean;
  onOpenCreateRoom?: () => void;
}

type MobileTab = 'stage' | 'collab' | 'friends';

export function RoomLayout({
  mainStage,
  collaborationPanel,
  zenMode = false,
  onOpenCreateRoom,
}: RoomLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [mobileTab, setMobileTab] = React.useState<MobileTab>('stage');

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-background text-text-primary lg:flex-row">
      {/* Column 1: Left Navigation & Social Sidebar (Desktop) */}
      <div className="hidden lg:block shrink-0">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          onOpenCreateRoom={onOpenCreateRoom}
        />
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 h-full">
            <Sidebar onOpenCreateRoom={onOpenCreateRoom} />
            <Button
              variant="icon"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Đóng menu"
              className="absolute right-2 top-3 h-8 w-8"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Mobile Top Header */}
      <div className="flex h-12 items-center justify-between border-b border-border bg-surface px-4 lg:hidden shrink-0">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Mở menu"
          className="h-8 w-8"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <span className="text-sm font-bold tracking-tight">VibeRoom</span>
        <div className="w-8" />
      </div>

      {/* Column 2: Main Stage (Flexible) */}
      <main
        className={cn(
          'flex-1 min-w-0 min-h-0 flex-col overflow-y-auto',
          mobileTab === 'stage' ? 'flex' : 'hidden lg:flex',
        )}
      >
        {mainStage}
      </main>

      {/* Column 3: Collaboration Panel (~340px, hidden in Zen Mode on desktop) */}
      {!zenMode && (
        <aside
          className={cn(
            'w-full lg:w-[340px] shrink-0 border-l border-border bg-surface/90 backdrop-blur-md flex-col min-h-0',
            mobileTab === 'collab' ? 'flex flex-1 lg:flex-initial' : 'hidden lg:flex',
          )}
        >
          {collaborationPanel}
        </aside>
      )}

      {/* Mobile Friends View */}
      {mobileTab === 'friends' && (
        <div className="flex-1 min-h-0 overflow-y-auto lg:hidden">
          <Sidebar onOpenCreateRoom={onOpenCreateRoom} className="w-full border-r-0" />
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Điều hướng phòng"
        className="flex h-14 items-center justify-around border-t border-border bg-surface px-2 lg:hidden shrink-0"
      >
        <button
          type="button"
          onClick={() => setMobileTab('stage')}
          className={cn(
            'flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium cursor-pointer',
            mobileTab === 'stage' ? 'text-primary-hover' : 'text-text-muted',
          )}
        >
          <Disc3 className="h-4 w-4" />
          <span>Phòng nhạc</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('collab')}
          className={cn(
            'flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium cursor-pointer',
            mobileTab === 'collab' ? 'text-primary-hover' : 'text-text-muted',
          )}
        >
          <div className="flex items-center gap-1">
            <ListMusic className="h-4 w-4" />
            <MessageSquare className="h-3.5 w-3.5" />
          </div>
          <span>Hàng chờ &amp; Chat</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('friends')}
          className={cn(
            'flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium cursor-pointer',
            mobileTab === 'friends' ? 'text-primary-hover' : 'text-text-muted',
          )}
        >
          <Users className="h-4 w-4" />
          <span>Bạn bè</span>
        </button>
      </nav>
    </div>
  );
}
