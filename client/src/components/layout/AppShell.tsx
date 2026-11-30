import * as React from 'react';
import { Menu, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { Sidebar } from './Sidebar';

export interface AppShellProps {
  children: React.ReactNode;
  onOpenCreateRoom?: () => void;
}

export function AppShell({ children, onOpenCreateRoom }: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-text-primary">
      {/* Desktop Left Sidebar */}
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

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0 h-full">
        {/* Mobile Top Bar */}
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

        <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
