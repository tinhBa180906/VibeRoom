import { useEffect, useState } from 'react';
import { Coffee, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { Badge, Button, Tooltip } from '@/components/ui';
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

  useEffect(() => {
    if (state.status !== 'RUNNING') return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [state.status]);

  const secondsLeft = computeDisplaySeconds(state, nowMs);
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const hostTip = 'Chỉ Chủ phòng mới có quyền điều khiển';
  const nextMode: PomodoroMode = state.mode === '25_5' ? '50_10' : '25_5';

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-border-strong bg-surface-elevated/90 px-3 py-1.5 shadow-sm">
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

      <span className="font-mono text-sm font-semibold tracking-wider text-text-primary">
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
              ? state.status === 'RUNNING'
                ? 'Tạm dừng Pomodoro'
                : 'Bắt đầu Pomodoro'
              : hostTip
          }
        >
          <Button
            variant="ghost"
            size="icon"
            disabled={!isHost}
            onClick={() =>
              onControl(state.status === 'RUNNING' ? 'PAUSE' : 'START', state.mode)
            }
            aria-label={state.status === 'RUNNING' ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro'}
            className="h-7 w-7"
          >
            {state.status === 'RUNNING' ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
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
  );
}
