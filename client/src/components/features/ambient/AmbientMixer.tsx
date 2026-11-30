import { useState } from 'react';
import { CloudRain, Coffee, Flame, Sliders, VolumeX, Waves, Wind } from 'lucide-react';
import { Button, Slider } from '@/components/ui';
import { AmbientChannel } from '@/types/ui';
import { DEFAULT_AMBIENT_CHANNELS } from '@/utils/mockData';

const CHANNEL_ICONS: Record<AmbientChannel['id'], typeof CloudRain> = {
  rain: CloudRain,
  fire: Flame,
  cafe: Coffee,
  waves: Waves,
  wind: Wind,
};

export function AmbientMixer() {
  const [channels, setChannels] = useState<AmbientChannel[]>(DEFAULT_AMBIENT_CHANNELS);

  const updateVolume = (id: AmbientChannel['id'], volume: number) => {
    setChannels((prev) => prev.map((ch) => (ch.id === id ? { ...ch, volume } : ch)));
  };

  const muteAll = () => {
    setChannels((prev) => prev.map((ch) => ({ ...ch, volume: 0 })));
  };

  const activeCount = channels.filter((c) => c.volume > 0).length;

  return (
    <div className="rounded-xl border border-border bg-surface/85 backdrop-blur-md p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-accent" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            Ambient Mixer
          </h3>
          {activeCount > 0 && (
            <span className="rounded-full bg-accent/15 px-2 py-0.5 font-mono text-[10px] font-medium text-accent-hover">
              {activeCount} kênh bật
            </span>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={muteAll}
          disabled={activeCount === 0}
          className="h-7 px-2 text-[11px] text-text-muted"
        >
          <VolumeX className="h-3.5 w-3.5" />
          Tắt hết
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        {channels.map((ch) => {
          const Icon = CHANNEL_ICONS[ch.id];
          const isActive = ch.volume > 0;
          return (
            <div
              key={ch.id}
              className="rounded-lg border border-border bg-background/50 p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-accent-hover' : 'text-text-subtle'}`}
                  />
                  <span className="truncate text-xs font-medium text-text-secondary">
                    {ch.label}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-text-muted">{ch.volume}%</span>
              </div>
              <Slider
                value={ch.volume}
                min={0}
                max={100}
                accentColor="accent"
                onChange={(val) => updateVolume(ch.id, val)}
                ariaLabel={`Âm lượng ${ch.label}`}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
