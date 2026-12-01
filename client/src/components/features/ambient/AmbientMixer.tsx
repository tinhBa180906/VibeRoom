import { useEffect, useRef, useState } from 'react';
import { CloudRain, Coffee, Flame, Sliders, VolumeX, Waves, Wind } from 'lucide-react';
import { Button, Slider } from '@/components/ui';
import { AmbientAudioEngine, AmbientChannelId } from '@/lib/ambientAudio';

interface ChannelUiState {
  id: AmbientChannelId;
  label: string;
  volume: number;
}

const INITIAL_CHANNELS: ChannelUiState[] = [
  { id: 'rain', label: 'Mưa rơi', volume: 0 },
  { id: 'fire', label: 'Lửa trại', volume: 0 },
  { id: 'cafe', label: 'Quán cà phê', volume: 0 },
  { id: 'waves', label: 'Sóng biển', volume: 0 },
  { id: 'wind', label: 'Gió đêm', volume: 0 },
];

const CHANNEL_ICONS: Record<AmbientChannelId, typeof CloudRain> = {
  rain: CloudRain,
  fire: Flame,
  cafe: Coffee,
  waves: Waves,
  wind: Wind,
};

export function AmbientMixer() {
  const [channels, setChannels] = useState<ChannelUiState[]>(INITIAL_CHANNELS);
  const engineRef = useRef<AmbientAudioEngine | null>(null);

  useEffect(() => {
    const engine = new AmbientAudioEngine();
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const updateVolume = (id: AmbientChannelId, volume: number) => {
    setChannels((prev) => prev.map((ch) => (ch.id === id ? { ...ch, volume } : ch)));
    engineRef.current?.setChannelVolume(id, volume);
  };

  const muteAll = () => {
    setChannels((prev) => prev.map((ch) => ({ ...ch, volume: 0 })));
    engineRef.current?.muteAll();
  };

  const activeCount = channels.filter((c) => c.volume > 0).length;

  return (
    <div className="rounded-2xl border border-white/12 bg-[#0d1018]/92 backdrop-blur-2xl p-4 shadow-[0_24px_64px_rgba(0,0,0,0.75)] space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-accent" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            Ambient Mixer (Web Audio)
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
