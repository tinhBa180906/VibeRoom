import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

interface SoundCloudWidget {
  bind: (event: string, listener: (data?: unknown) => void) => void;
  unbind: (event: string) => void;
  play: () => void;
  pause: () => void;
  seekTo: (milliseconds: number) => void;
  setVolume: (volume: number) => void;
  getDuration: (cb: (durationMs: number) => void) => void;
  getPosition: (cb: (positionMs: number) => void) => void;
}

interface SoundCloudNamespace {
  Widget: {
    (iframe: HTMLIFrameElement): SoundCloudWidget;
    Events: {
      READY: string;
      PLAY_PROGRESS: string;
      FINISH: string;
      ERROR: string;
    };
  };
}

declare global {
  interface Window {
    SC?: SoundCloudNamespace;
  }
}

let scScriptPromise: Promise<void> | null = null;

function ensureSoundCloudApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.SC?.Widget) return Promise.resolve();
  if (scScriptPromise) return scScriptPromise;

  scScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-sc-widget-api="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('SC API load error')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://w.soundcloud.com/player/api.js';
    script.async = true;
    script.dataset.scWidgetApi = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('SC API load error'));
    document.head.appendChild(script);
  });

  return scScriptPromise;
}

export interface SoundCloudBridgeHandle {
  seekTo: (seconds: number) => void;
}

export interface SoundCloudAudioBridgeProps {
  trackUrl: string;
  playing: boolean;
  volumePercent: number;
  onReady?: () => void;
  onTimeUpdate?: (sec: number) => void;
  onDuration?: (sec: number) => void;
  onEnded?: () => void;
  onError?: () => void;
}

export const SoundCloudAudioBridge = forwardRef<
  SoundCloudBridgeHandle,
  SoundCloudAudioBridgeProps
>(function SoundCloudAudioBridge(
  { trackUrl, playing, volumePercent, onReady, onTimeUpdate, onDuration, onEnded, onError },
  ref,
) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const widgetRef = useRef<SoundCloudWidget | null>(null);
  const readyRef = useRef(false);
  const playingPropRef = useRef(playing);
  const volumePropRef = useRef(volumePercent);

  useImperativeHandle(ref, () => ({
    seekTo(seconds: number) {
      if (readyRef.current && widgetRef.current) {
        widgetRef.current.seekTo(Math.max(0, seconds * 1000));
      }
    },
  }));

  useEffect(() => {
    playingPropRef.current = playing;
    volumePropRef.current = volumePercent;
  }, [playing, volumePercent]);

  useEffect(() => {
    let cancelled = false;
    readyRef.current = false;

    void ensureSoundCloudApi()
      .then(() => {
        if (cancelled || !iframeRef.current || !window.SC?.Widget) return;
        const SC = window.SC;
        const widget = SC.Widget(iframeRef.current);
        widgetRef.current = widget;

        widget.bind(SC.Widget.Events.READY, () => {
          if (cancelled) return;
          readyRef.current = true;
          widget.setVolume(Math.min(100, Math.max(0, volumePropRef.current)));
          widget.getDuration((ms) => {
            if (!cancelled && ms > 0) onDuration?.(ms / 1000);
          });
          if (playingPropRef.current) {
            widget.play();
          }
          onReady?.();
        });

        widget.bind(SC.Widget.Events.PLAY_PROGRESS, (raw) => {
          const data = raw as { currentPosition?: number } | undefined;
          if (!cancelled && typeof data?.currentPosition === 'number') {
            onTimeUpdate?.(data.currentPosition / 1000);
          }
        });

        widget.bind(SC.Widget.Events.FINISH, () => {
          if (!cancelled) onEnded?.();
        });

        widget.bind(SC.Widget.Events.ERROR, () => {
          if (!cancelled) onError?.();
        });
      })
      .catch(() => {
        if (!cancelled) onError?.();
      });

    return () => {
      cancelled = true;
      readyRef.current = false;
      widgetRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackUrl]);

  useEffect(() => {
    if (!readyRef.current || !widgetRef.current) return;
    if (playing) {
      widgetRef.current.play();
    } else {
      widgetRef.current.pause();
    }
  }, [playing]);

  useEffect(() => {
    if (!readyRef.current || !widgetRef.current) return;
    widgetRef.current.setVolume(Math.min(100, Math.max(0, volumePercent)));
  }, [volumePercent]);

  const src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(trackUrl)}&auto_play=false&visual=false&show_comments=false&buying=false&sharing=false&download=false`;

  return (
    <iframe
      ref={iframeRef}
      title="SoundCloud Audio Bridge"
      src={src}
      allow="autoplay"
      className="opacity-0 pointer-events-none absolute w-px h-px overflow-hidden border-0"
    />
  );
});
