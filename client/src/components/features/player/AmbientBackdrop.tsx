import { useState } from 'react';
import { cn } from '@/lib/utils';

export interface AmbientBackdropProps {
  thumbnailUrl?: string | null;
  isPlaying: boolean;
  subtle?: boolean;
  seamlessBleed?: boolean;
  pausedForCinema?: boolean;
}

const FILM_GRAIN_SVG_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E";

function getFallbackYouTubeThumb(url: string): string | null {
  if (url.includes('/maxresdefault.jpg')) {
    return url.replace('/maxresdefault.jpg', '/hqdefault.jpg');
  }
  return null;
}

export function AmbientBackdrop({
  thumbnailUrl,
  isPlaying,
  subtle = false,
  seamlessBleed = false,
  pausedForCinema = false,
}: AmbientBackdropProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (pausedForCinema) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden bg-[#06080e]"
      />
    );
  }

  const effectiveUrl =
    thumbnailUrl && failedUrl === thumbnailUrl
      ? getFallbackYouTubeThumb(thumbnailUrl)
      : (thumbnailUrl ?? null);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden bg-[#07070c]"
    >
      {/* Layer 1: Static GPU-accelerated Blurred Artwork (dimmed ~60% in Cinema/Video mode) */}
      {effectiveUrl ? (
        <img
          key={effectiveUrl}
          src={effectiveUrl}
          alt=""
          onLoad={(e) => {
            if (
              e.currentTarget.naturalWidth <= 120 &&
              thumbnailUrl &&
              thumbnailUrl.includes('/maxresdefault.jpg') &&
              failedUrl !== thumbnailUrl
            ) {
              setFailedUrl(thumbnailUrl);
            }
          }}
          onError={() => {
            if (thumbnailUrl && failedUrl !== thumbnailUrl) {
              setFailedUrl(thumbnailUrl);
            }
          }}
          className={cn(
            'h-full w-full object-cover will-change-transform transition-all duration-1000 ease-out',
            subtle
              ? 'blur-[115px] saturate-[1.55]'
              : seamlessBleed
                ? 'blur-[115px] saturate-[1.75]'
                : 'blur-[95px] saturate-[1.85]',
            subtle
              ? isPlaying
                ? 'scale-120 opacity-[0.46]'
                : 'scale-115 opacity-[0.34]'
              : isPlaying
                ? 'scale-125 opacity-75'
                : 'scale-115 opacity-52',
          )}
        />
      ) : (
        <div
          className={cn(
            'h-full w-full will-change-transform transition-opacity duration-700 bg-[radial-gradient(circle_at_25%_20%,rgba(124,92,255,0.18),transparent_54%),radial-gradient(circle_at_78%_75%,rgba(245,158,11,0.11),transparent_54%)]',
            subtle && 'opacity-65',
          )}
        />
      )}

      {/* Layer 2: Cinema / Lounge Radial Vignette */}
      <div
        className={cn(
          'absolute inset-0 transition-opacity duration-700',
          subtle
            ? 'bg-[radial-gradient(ellipse_at_center,transparent_32%,rgba(7,7,12,0.8)_96%)]'
            : seamlessBleed
              ? 'bg-[radial-gradient(ellipse_at_44%_50%,transparent_44%,rgba(7,7,12,0.62)_98%)]'
              : 'bg-[radial-gradient(ellipse_at_center,transparent_38%,rgba(7,7,12,0.72)_96%)]',
        )}
      />
      <div
        className={cn(
          'absolute inset-0 transition-colors duration-700',
          subtle ? 'bg-[#07070c]/32' : 'bg-[#07070c]/20',
        )}
      />

      {/* Layer 3: Ultra-Fine Film Grain SVG Overlay (eliminates dark gradient banding) */}
      <div
        style={{ backgroundImage: `url("${FILM_GRAIN_SVG_DATA_URI}")` }}
        className="absolute inset-0 bg-repeat opacity-[0.025] mix-blend-overlay"
      />
    </div>
  );
}
