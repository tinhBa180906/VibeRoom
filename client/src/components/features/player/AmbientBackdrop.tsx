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
      className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden bg-[#09090d]"
    >
      {/* Layer 1: GPU-accelerated Blurred Artwork or Subtle Dark Mesh */}
      {effectiveUrl ? (
        <img
          key={effectiveUrl}
          src={effectiveUrl}
          alt=""
          onError={() => {
            if (thumbnailUrl && failedUrl !== thumbnailUrl) {
              setFailedUrl(thumbnailUrl);
            }
          }}
          className={cn(
            'h-full w-full object-cover will-change-transform transition-all duration-1000 ease-out',
            'blur-[105px] saturate-[1.6]',
            isPlaying ? 'scale-125 opacity-55' : 'scale-115 opacity-35',
          )}
        />
      ) : (
        <div className="h-full w-full will-change-transform bg-[radial-gradient(circle_at_25%_20%,rgba(124,92,255,0.14),transparent_48%),radial-gradient(circle_at_78%_75%,rgba(245,158,11,0.08),transparent_48%)]" />
      )}

      {/* Layer 2: Contrast-balancing Radial Vignette & Soft Scrim */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_18%,rgba(9,9,13,0.86)_90%)]" />
      <div className="absolute inset-0 bg-[#09090d]/45" />
    </div>
  );
}
