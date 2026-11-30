import { useEffect, useState } from 'react';
import { Coffee, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { Badge, Button, Tooltip } from '@/components/ui';

export interface PomodoroWidgetProps {
  isHost: boolean;
}

export function PomodoroWidget({ isHost }: PomodoroWidgetProps) {
  const [mode, setMode] = useState<'focus' | 'break'>('focus');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          const nextMode = mode === 'focus' ? 'break' : 'focus';
          setMode(nextMode);
          return nextMode === 'focus' ? 25 * 60 : 5 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [running, mode]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const hostTip = 'Chỉ Chủ phòng mới có quyền điều khiển';

  const handleReset = () => {
    setRunning(false);
    setSecondsLeft(mode === 'focus' ? 25 * 60 : 5 * 60);
  };

  return (
    <div className="inline-flex items-center gap-2.5 rounded-full border border-border-strong bg-surface-elevated/90 px-3 py-1.5 shadow-sm">
      <Badge variant={mode === 'focus' ? 'primary' : 'accent'} className="text-[10px]">
        {mode === 'focus' ? (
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

      <div className="flex items-center gap-1 border-l border-border pl-2">
        <Tooltip content={isHost ? (running ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro') : hostTip}>
          <Button
            variant="ghost"
            size="icon"
            disabled={!isHost}
            onClick={() => setRunning((r) => !r)}
            aria-label={running ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro'}
            className="h-7 w-7"
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </Button>
        </Tooltip>

        <Tooltip content={isHost ? 'Đặt lại đồng hồ' : hostTip}>
          <Button
            variant="ghost"
            size="icon"
            disabled={!isHost}
            onClick={handleReset}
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
