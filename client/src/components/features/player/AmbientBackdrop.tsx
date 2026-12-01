import { useState } from 'react';
import { cn } from '@/lib/utils';

export interface AmbientBackdropProps {
  thumbnailUrl?: string | null;
  isPlaying: boolean;
}

function getFallbackYouTubeThumb(url: string): string | null {
  if (url.includes('/maxresdefault.jpg')) {
    return url.replace('/maxresdefault.jpg', '/hqdefault.jpg');
  }
  return null;
}

export function AmbientBackdrop({ thumbnailUrl, isPlaying }: AmbientBackdropProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const effectiveUrl =
    thumbnailUrl && failedUrl === thumbnailUrl
      ? getFallbackYouTubeThumb(thumbnailUrl)
      : (thumbnailUrl ?? null);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden bg-[#07070c]"
    >
      {/* Layer 1: Vivid GPU-accelerated Blurred Artwork or Soft Mesh */}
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
            'blur-[95px] saturate-[1.85]',
            isPlaying ? 'scale-125 opacity-75' : 'scale-115 opacity-55',
          )}
        />
      ) : (
        <div className="h-full w-full will-change-transform bg-[radial-gradient(circle_at_25%_20%,rgba(124,92,255,0.2),transparent_52%),radial-gradient(circle_at_78%_75%,rgba(245,158,11,0.12),transparent_52%)]" />
      )}

      {/* Layer 2: Light Edge Vignette & Subtle Scrim so colors shine through */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_38%,rgba(7,7,12,0.72)_96%)]" />
      <div className="absolute inset-0 bg-[#07070c]/20" />
    </div>
  );
}
