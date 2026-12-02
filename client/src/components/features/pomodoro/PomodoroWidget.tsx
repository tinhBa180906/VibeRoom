import { useEffect, useRef, useState } from 'react';
import { Coffee, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { Badge, Button, Tooltip } from '@/components/ui';
import { cn } from '@/lib/utils';
import { PomodoroMode, PomodoroState } from '@/stores/roomStore';

export interface PomodoroWidgetProps {
  isHost: boolean;
  state: PomodoroState;
  onControl: (action: 'START' | 'PAUSE' | 'RESET', mode: PomodoroMode) => void;
}

function computeDisplaySeconds(state: PomodoroState, nowMs: number): number {
  if (state.status !== 'RUNNING') return Math.max(0, state.remainingSec);
  const elapsed = Math.floor((nowMs - state.serverTimestamp) / 1000);
  return Math.max(0, state.remainingSec - Math.max(0, elapsed));
}

export function PomodoroWidget({ isHost, state, onControl }: PomodoroWidgetProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverWrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (state.status !== 'RUNNING') return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [state.status]);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (
        popoverWrapperRef.current &&
        !popoverWrapperRef.current.contains(e.target as Node)
      ) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [popoverOpen]);

  const secondsLeft = computeDisplaySeconds(state, nowMs);
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const hostTip = 'Chỉ Chủ phòng mới có quyền điều khiển';
  const nextMode: PomodoroMode = state.mode === '25_5' ? '50_10' : '25_5';
  const isRunning = state.status === 'RUNNING';

  return (
    <>
      {/* Desktop (>= lg): Full Inline Pomodoro Bar — 100% preserved */}
      <div className="hidden lg:inline-flex items-center gap-2 rounded-full border border-border-strong bg-surface-elevated/90 px-3 py-1.5 shadow-sm">
        <Badge variant={state.phase === 'FOCUS' ? 'primary' : 'accent'} className="text-[10px]">
          {state.phase === 'FOCUS' ? (
            <>
              <Timer className="h-3 w-3" />
              Focus
            </>
          ) : (
            <>
              <Coffee className="h-3 w-3" />
              Nghỉ
            </>
          )}
        </Badge>

        <span className="font-mono tabular-nums text-sm font-semibold tracking-wider text-text-primary">
          {mins}:{secs}
        </span>

        <Tooltip
          side="bottom"
          content={isHost ? `Đổi chế độ sang ${nextMode === '50_10' ? '50/10' : '25/5'}` : hostTip}
        >
          <button
            type="button"
            disabled={!isHost}
            onClick={() => onControl('RESET', nextMode)}
            className="rounded px-1.5 py-0.5 font-mono text-[10px] text-text-muted hover:bg-glass-hover hover:text-text-primary disabled:pointer-events-none disabled:opacity-50 cursor-pointer"
          >
            {state.mode === '50_10' ? '50/10' : '25/5'}
          </button>
        </Tooltip>

        <div className="flex items-center gap-1 border-l border-border pl-1.5">
          <Tooltip
            side="bottom"
            content={
              isHost
                ? isRunning
                  ? 'Tạm dừng Pomodoro'
                  : 'Bắt đầu Pomodoro'
                : hostTip
            }
          >
            <Button
              variant="ghost"
              size="icon"
              disabled={!isHost}
              onClick={() => onControl(isRunning ? 'PAUSE' : 'START', state.mode)}
              aria-label={isRunning ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro'}
              className="h-7 w-7"
            >
              {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </Button>
          </Tooltip>

          <Tooltip side="bottom" content={isHost ? 'Đặt lại đồng hồ' : hostTip}>
            <Button
              variant="ghost"
              size="icon"
              disabled={!isHost}
              onClick={() => onControl('RESET', state.mode)}
              aria-label="Đặt lại Pomodoro"
              className="h-7 w-7"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </Tooltip>
        </div>
      </div>

      {/* Mobile & Tablet (< lg): Compact Pill Trigger + Glass Control Popover */}
      <div ref={popoverWrapperRef} className="relative lg:hidden">
        <button
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          aria-expanded={popoverOpen}
          aria-label="Đồng hồ Pomodoro"
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors cursor-pointer',
            isRunning
              ? 'border-white/20 bg-white/[0.1] text-white'
              : 'border-white/10 bg-white/[0.06] text-white/80 hover:bg-white/10',
          )}
        >
          {state.phase === 'FOCUS' ? (
            <Timer className="h-3.5 w-3.5 shrink-0 text-white/80" />
          ) : (
            <Coffee className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          )}
          <span className="font-mono tabular-nums text-[11px] font-semibold">
            {state.status !== 'IDLE' ? `${mins}:${secs}` : 'Focus'}
          </span>
        </button>

        {popoverOpen && (
          <div className="absolute right-0 top-full z-50 mt-2 w-56 rounded-2xl border border-white/15 bg-[#10121c]/95 p-3 text-white shadow-[0_20px_50px_rgba(0,0,0,0.65)] backdrop-blur-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white/85">
                {state.phase === 'FOCUS' ? (
                  <>
                    <Timer className="h-3.5 w-3.5 text-primary-hover" />
                    Phiên Tập trung
                  </>
                ) : (
                  <>
                    <Coffee className="h-3.5 w-3.5 text-amber-300" />
                    Giờ Nghỉ ngắn
                  </>
                )}
              </span>

              <button
                type="button"
                disabled={!isHost}
                onClick={() => onControl('RESET', nextMode)}
                className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-white/80 hover:bg-white/12 disabled:opacity-45 cursor-pointer"
              >
                {state.mode === '50_10' ? '50/10 phút' : '25/5 phút'}
              </button>
            </div>

            <div className="py-1 text-center font-mono tabular-nums text-2xl font-bold tracking-wider text-white">
              {mins}:{secs}
            </div>

            {isHost ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onControl(isRunning ? 'PAUSE' : 'START', state.mode)}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-white text-xs font-semibold text-zinc-950 active:scale-95 transition-transform cursor-pointer"
                >
                  {isRunning ? (
                    <>
                      <Pause className="h-3.5 w-3.5 fill-zinc-950" />
                      Tạm dừng
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-zinc-950" />
                      Bắt đầu
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onControl('RESET', state.mode)}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.07] text-xs font-medium text-white hover:bg-white/12 active:scale-95 transition-all cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Đặt lại
                </button>
              </div>
            ) : (
              <p className="text-center text-[11px] text-white/45">{hostTip}</p>
            )}
          </div>
        )}
      </div>
    </>
  );
}
