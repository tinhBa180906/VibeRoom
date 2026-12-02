import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import {
  LyricLineDto,
  LyricsCandidateDto,
  LyricsDto,
  lyricsService,
} from '@/services/lyrics.service';
import { RealtimeQueueItem } from '@/stores/roomStore';

const MIN_LYRICS_OFFSET_SEC = -15;
const MAX_LYRICS_OFFSET_SEC = 15;
const LYRICS_OFFSET_PREFIX = 'viberoom:lyrics-offset:';

function clampLyricsOffset(sec: number): number {
  if (!Number.isFinite(sec)) return 0;
  const snapped = Math.round(sec * 2) / 2;
  const clamped = Math.min(MAX_LYRICS_OFFSET_SEC, Math.max(MIN_LYRICS_OFFSET_SEC, snapped));
  return Object.is(clamped, -0) ? 0 : clamped;
}

export function readStoredLyricsOffset(storageTrackKey?: string | null): number {
  if (!storageTrackKey || typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(`${LYRICS_OFFSET_PREFIX}${storageTrackKey}`);
    if (!raw) return 0;
    const parsed = Number(raw);
    return clampLyricsOffset(parsed);
  } catch {
    return 0;
  }
}

function persistLyricsOffset(storageTrackKey: string, offsetSec: number): void {
  if (!storageTrackKey || typeof window === 'undefined') return;
  try {
    const key = `${LYRICS_OFFSET_PREFIX}${storageTrackKey}`;
    if (offsetSec === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, String(offsetSec));
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

interface PlayerClockState {
  currentTime: number;
  duration: number;
  manualQueryByTrack: Record<string, string>;
  selectedCandidateIdByTrack: Record<string, number | null>;
  offsetByTrackUrl: Record<string, number>;
  seekHandler: ((timeSec: number) => void) | null;
  setProgress: (currentTime: number, duration: number) => void;
  setManualQuery: (trackKey: string, query: string) => void;
  setSelectedCandidateId: (trackKey: string, candidateId: number | null) => void;
  setTrackLyricsOffset: (trackUrl: string, offsetSec: number) => void;
  setSeekHandler: (handler: ((timeSec: number) => void) | null) => void;
  resetClock: () => void;
}

/**
 * Lightweight clock, sync-offset & manual-query store isolated from RoomPage so high-frequency
 * playback ticks (~4Hz) only re-render active lyric consumers (FocusLyricsPanel / DeskCompanionWidget).
 */
export const usePlayerClockStore = create<PlayerClockState>((set) => ({
  currentTime: 0,
  duration: 0,
  manualQueryByTrack: {},
  selectedCandidateIdByTrack: {},
  offsetByTrackUrl: {},
  seekHandler: null,
  setProgress: (currentTime, duration) =>
    set((state) => {
      if (
        Math.abs(state.currentTime - currentTime) < 0.12 &&
        Math.abs(state.duration - duration) < 0.5
      ) {
        return state;
      }
      return { currentTime, duration };
    }),
  setManualQuery: (trackKey, query) =>
    set((state) => ({
      manualQueryByTrack: {
        ...state.manualQueryByTrack,
        [trackKey]: query,
      },
      selectedCandidateIdByTrack: {
        ...state.selectedCandidateIdByTrack,
        [trackKey]: null,
      },
    })),
  setSelectedCandidateId: (trackKey, candidateId) =>
    set((state) => ({
      selectedCandidateIdByTrack: {
        ...state.selectedCandidateIdByTrack,
        [trackKey]: candidateId,
      },
    })),
  setTrackLyricsOffset: (trackUrl, offsetSec) => {
    const clean = clampLyricsOffset(offsetSec);
    persistLyricsOffset(trackUrl, clean);
    set((state) => ({
      offsetByTrackUrl: {
        ...state.offsetByTrackUrl,
        [trackUrl]: clean,
      },
    }));
  },
  setSeekHandler: (seekHandler) => set({ seekHandler }),
  resetClock: () =>
    set({
      currentTime: 0,
      duration: 0,
      manualQueryByTrack: {},
      selectedCandidateIdByTrack: {},
      seekHandler: null,
    }),
}));

export function buildTrackLyricsKey(track: RealtimeQueueItem | null): string {
  return track ? `${track.id}::${track.trackUrl}` : 'idle';
}

export interface UseSyncedLyricsResult {
  lyrics: LyricsDto | undefined;
  candidates: LyricsCandidateDto[];
  selectedCandidateId: number | null;
  selectCandidateForTrack: (candidateId: number | null) => void;
  isLoading: boolean;
  isFetching: boolean;
  syncedLines: LyricLineDto[];
  plainLines: string[];
  activeIndex: number;
  currentLyricText: string | null;
  nextLyricText: string | null;
  activeManualQuery: string;
  setManualQueryForTrack: (query: string) => void;
  offsetSec: number;
  adjustOffsetBy: (deltaSec: number) => void;
  resetOffset: () => void;
}

export function useSyncedLyrics(
  currentTrack: RealtimeQueueItem | null,
  currentTime: number,
  duration: number,
): UseSyncedLyricsResult {
  const trackKey = buildTrackLyricsKey(currentTrack);
  const trackUrlKey = currentTrack?.trackUrl ?? '';

  const activeManualQuery = usePlayerClockStore(
    (s) => s.manualQueryByTrack[trackKey] ?? '',
  );
  const selectedCandidateId = usePlayerClockStore(
    (s) => s.selectedCandidateIdByTrack[trackKey] ?? null,
  );
  const storedMemOffset = usePlayerClockStore((s) =>
    trackUrlKey && Object.prototype.hasOwnProperty.call(s.offsetByTrackUrl, trackUrlKey)
      ? s.offsetByTrackUrl[trackUrlKey]
      : undefined,
  );

  const setManualQuery = usePlayerClockStore((s) => s.setManualQuery);
  const setSelectedCandidateId = usePlayerClockStore((s) => s.setSelectedCandidateId);
  const setTrackLyricsOffset = usePlayerClockStore((s) => s.setTrackLyricsOffset);

  const offsetSec = useMemo(() => {
    if (!trackUrlKey) return 0;
    if (storedMemOffset !== undefined) return storedMemOffset;
    return readStoredLyricsOffset(trackUrlKey);
  }, [trackUrlKey, storedMemOffset]);

  // Prefer live decoded media duration; ignore placeholder 180s until verified
  const resolvedDurationSec =
    duration > 0
      ? Math.round(duration)
      : currentTrack?.durationSec && currentTrack.durationSec !== 180
        ? Math.round(currentTrack.durationSec)
        : 0;

  const durationQueryBucket =
    resolvedDurationSec > 0 ? Math.round(resolvedDurationSec / 5) * 5 : 0;

  const optionalArtist = (
    currentTrack as (RealtimeQueueItem & { artist?: string | null }) | null
  )?.artist;

  const { data: rawLyrics, isLoading, isFetching } = useQuery({
    queryKey: [
      'lyrics',
      trackUrlKey,
      currentTrack?.trackTitle ?? '',
      optionalArtist ?? '',
      durationQueryBucket,
      activeManualQuery,
    ],
    queryFn: () =>
      lyricsService.getLyrics({
        title: currentTrack!.trackTitle,
        artist: optionalArtist,
        durationSec: resolvedDurationSec > 0 ? resolvedDurationSec : undefined,
        query: activeManualQuery || undefined,
      }),
    enabled: Boolean(currentTrack?.trackTitle),
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });

  const candidates = useMemo(() => rawLyrics?.candidates ?? [], [rawLyrics]);

  const effectiveLyrics: LyricsDto | undefined = useMemo(() => {
    if (!rawLyrics) return undefined;
    if (selectedCandidateId !== null && candidates.length > 0) {
      const picked = candidates.find((c) => c.id === selectedCandidateId);
      if (picked) {
        return {
          ...rawLyrics,
          mode: picked.mode,
          lines: picked.lines,
          plainLines: picked.plainLines,
          trackName: picked.trackName,
          artistName: picked.artistName,
        };
      }
    }
    return rawLyrics;
  }, [rawLyrics, selectedCandidateId, candidates]);

  const syncedLines = useMemo(
    () => (effectiveLyrics?.mode === 'synced' ? effectiveLyrics.lines : []),
    [effectiveLyrics],
  );
  const plainLines = useMemo(
    () => (effectiveLyrics?.mode === 'plain' ? effectiveLyrics.plainLines : []),
    [effectiveLyrics],
  );

  const effectiveTime = currentTime + offsetSec;

  const activeIndex = useMemo(() => {
    if (syncedLines.length === 0) return -1;
    const adjustedTime = effectiveTime + 0.12;
    let idx = -1;
    for (let i = 0; i < syncedLines.length; i++) {
      if (syncedLines[i].timeSec <= adjustedTime) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [syncedLines, effectiveTime]);

  const { currentLyricText, nextLyricText } = useMemo(() => {
    if (effectiveLyrics?.mode === 'synced' && syncedLines.length > 0) {
      if (activeIndex < 0) {
        return {
          currentLyricText: '♪ ...',
          nextLyricText: syncedLines[0]?.text ?? null,
        };
      }
      return {
        currentLyricText: syncedLines[activeIndex]?.text ?? null,
        nextLyricText: syncedLines[activeIndex + 1]?.text ?? null,
      };
    }

    if (effectiveLyrics?.mode === 'plain' && plainLines.length > 0) {
      if (duration <= 0) {
        return {
          currentLyricText: plainLines[0] ?? null,
          nextLyricText: plainLines[1] ?? null,
        };
      }
      const approxIdx = Math.min(
        plainLines.length - 1,
        Math.max(0, Math.floor((Math.max(0, effectiveTime) / duration) * plainLines.length)),
      );
      return {
        currentLyricText: plainLines[approxIdx] ?? null,
        nextLyricText: plainLines[approxIdx + 1] ?? null,
      };
    }

    return { currentLyricText: null, nextLyricText: null };
  }, [effectiveLyrics?.mode, syncedLines, plainLines, activeIndex, effectiveTime, duration]);

  const setManualQueryForTrack = (query: string) => {
    if (!currentTrack) return;
    setManualQuery(trackKey, query.trim());
  };

  const selectCandidateForTrack = (candidateId: number | null) => {
    if (!currentTrack) return;
    setSelectedCandidateId(trackKey, candidateId);
  };

  const adjustOffsetBy = (deltaSec: number) => {
    if (!trackUrlKey) return;
    setTrackLyricsOffset(trackUrlKey, offsetSec + deltaSec);
  };

  const resetOffset = () => {
    if (!trackUrlKey) return;
    setTrackLyricsOffset(trackUrlKey, 0);
  };

  return {
    lyrics: effectiveLyrics,
    candidates,
    selectedCandidateId,
    selectCandidateForTrack,
    isLoading,
    isFetching,
    syncedLines,
    plainLines,
    activeIndex,
    currentLyricText,
    nextLyricText,
    activeManualQuery,
    setManualQueryForTrack,
    offsetSec,
    adjustOffsetBy,
    resetOffset,
  };
}
