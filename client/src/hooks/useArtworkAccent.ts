import React, { useEffect, useState } from 'react';
import {
  ArtworkAccentTheme,
  DEFAULT_VIBE_ACCENT,
  extractArtworkAccent,
  getCachedArtworkAccent,
} from '@/utils/artworkColor';

export function buildAccentCssVariables(theme: ArtworkAccentTheme): React.CSSProperties {
  return {
    '--vibe-accent': theme.accentHex,
    '--vibe-accent-rgb': theme.accentRgb,
    '--vibe-accent-soft': theme.accentSoftCss,
  } as React.CSSProperties;
}

export function useArtworkAccent(
  imageUrl: string | null | undefined,
  seedKey?: string,
): ArtworkAccentTheme {
  const [resolvedEntry, setResolvedEntry] = useState<{
    url: string;
    theme: ArtworkAccentTheme;
  } | null>(() => {
    const syncCached = getCachedArtworkAccent(imageUrl);
    return imageUrl && syncCached ? { url: imageUrl, theme: syncCached } : null;
  });

  useEffect(() => {
    if (!imageUrl) return;

    const cached = getCachedArtworkAccent(imageUrl);
    if (cached) {
      const timer = window.setTimeout(() => {
        setResolvedEntry((prev) => (prev?.url === imageUrl ? prev : { url: imageUrl, theme: cached }));
      }, 0);
      return () => window.clearTimeout(timer);
    }

    let cancelled = false;
    void extractArtworkAccent(imageUrl, seedKey).then((theme) => {
      if (!cancelled) {
        setResolvedEntry({ url: imageUrl, theme });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [imageUrl, seedKey]);

  if (!imageUrl) {
    return DEFAULT_VIBE_ACCENT;
  }

  const instantCached = getCachedArtworkAccent(imageUrl);
  if (instantCached) {
    return instantCached;
  }

  return resolvedEntry?.url === imageUrl ? resolvedEntry.theme : DEFAULT_VIBE_ACCENT;
}
