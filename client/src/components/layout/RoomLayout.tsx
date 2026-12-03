import * as React from 'react';
import { Disc3, ListMusic, Menu, MessageSquare, Users, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { Sidebar } from './Sidebar';

export interface RoomLayoutProps {
  backdrop?: React.ReactNode;
  mainStage: React.ReactNode;
  collaborationPanel: React.ReactNode;
  zenMode?: boolean;
  style?: React.CSSProperties;
  onExitZenMode?: () => void;
  onOpenCreateRoom?: () => void;
}

type MobileTab = 'stage' | 'collab' | 'friends';

export function RoomLayout({
  backdrop,
  mainStage,
  collaborationPanel,
  zenMode = false,
  style,
  onExitZenMode,
  onOpenCreateRoom,
}: RoomLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [mobileTab, setMobileTab] = React.useState<MobileTab>('stage');

  // Allow pressing Escape to exit Focus / Zen Mode
  React.useEffect(() => {
    if (!zenMode || !onExitZenMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExitZenMode();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zenMode, onExitZenMode]);

  return (
    <div
      style={style}
      className="vibe-accent-scope relative flex h-dvh w-full max-w-full flex-col overflow-hidden bg-[#09090d] text-text-primary lg:flex-row"
    >
      {/* Ambient Backdrop Layer */}
      {backdrop}

      {/* Column 1: Left Navigation & Social Sidebar (Desktop — hidden smoothly in Zen Mode) */}
      {!zenMode && (
        <div className="relative z-20 hidden lg:block shrink-0">
          <Sidebar
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
            onOpenCreateRoom={onOpenCreateRoom}
            className="bg-[#0a0b10]/55 backdrop-blur-2xl border-white/[0.06]"
          />
        </div>
      )}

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
      <div className="relative z-10 flex min-h-12 items-center justify-between border-b border-white/[0.07] bg-black/35 backdrop-blur-xl px-3 pt-[env(safe-area-inset-top)] lg:hidden shrink-0">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Mở menu"
          className="h-10 w-10"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <span className="text-sm font-bold tracking-tight">VibeRoom</span>
        <div className="w-10" />
      </div>

      {/* Column 2: Main Stage (No z-index stacking context so Cinema Glass fixed MV stays at z-0 behind Sidebar/Aside) */}
      <main
        className={cn(
          'relative flex-1 min-w-0 min-h-0 flex-col overflow-y-auto lg:overflow-hidden',
          mobileTab === 'stage' ? 'flex' : 'hidden lg:flex',
        )}
      >
        {mainStage}
      </main>

      {/* Column 3: Collaboration Panel (~340px, Floating Translucent Glass on lg, readable 72% on mobile) */}
      {!zenMode && (
        <aside
          className={cn(
            'relative z-20 w-full min-w-0 lg:w-[340px] shrink-0 border-l border-white/[0.08] bg-[#090b12]/72 lg:bg-[#090b12]/42 backdrop-blur-2xl flex-col min-h-0',
            mobileTab === 'collab' ? 'flex flex-1 lg:flex-initial' : 'hidden lg:flex',
          )}
        >
          {collaborationPanel}
        </aside>
      )}

      {/* Mobile Friends View */}
      {mobileTab === 'friends' && (
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto lg:hidden">
          <Sidebar
            onOpenCreateRoom={onOpenCreateRoom}
            className="w-full border-r-0 bg-black/25 backdrop-blur-xl"
          />
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (iOS Safari Safe-Area Aware) */}
      <nav
        aria-label="Điều hướng phòng"
        className="relative z-10 flex min-h-14 items-center justify-around border-t border-white/[0.08] bg-black/55 backdrop-blur-2xl px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] lg:hidden shrink-0"
      >
        <button
          type="button"
          onClick={() => setMobileTab('stage')}
          className={cn(
            'flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium cursor-pointer',
            mobileTab === 'stage' ? 'text-white' : 'text-white/55',
          )}
        >
          <Disc3 className="h-4 w-4" />
          <span>Phòng nhạc</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('collab')}
          className={cn(
            'flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium cursor-pointer',
            mobileTab === 'collab' ? 'text-white' : 'text-white/55',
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
            'flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium cursor-pointer',
            mobileTab === 'friends' ? 'text-white' : 'text-white/55',
          )}
        >
          <Users className="h-4 w-4" />
          <span>Bạn bè</span>
        </button>
      </nav>
    </div>
  );
}
