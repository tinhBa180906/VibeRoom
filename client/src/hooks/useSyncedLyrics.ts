import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { LyricLineDto, LyricsDto, lyricsService } from '@/services/lyrics.service';
import { RealtimeQueueItem } from '@/stores/roomStore';

interface PlayerClockState {
  currentTime: number;
  duration: number;
  manualQueryByTrack: Record<string, string>;
  seekHandler: ((timeSec: number) => void) | null;
  setProgress: (currentTime: number, duration: number) => void;
  setManualQuery: (trackKey: string, query: string) => void;
  setSeekHandler: (handler: ((timeSec: number) => void) | null) => void;
  resetClock: () => void;
}

/**
 * Lightweight clock & manual-query store isolated from RoomPage so high-frequency
 * playback ticks (~4Hz) only re-render active lyric consumers (FocusLyricsPanel / DeskCompanionWidget).
 */
export const usePlayerClockStore = create<PlayerClockState>((set) => ({
  currentTime: 0,
  duration: 0,
  manualQueryByTrack: {},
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
    })),
  setSeekHandler: (seekHandler) => set({ seekHandler }),
  resetClock: () =>
    set({ currentTime: 0, duration: 0, manualQueryByTrack: {}, seekHandler: null }),
}));

export function buildTrackLyricsKey(track: RealtimeQueueItem | null): string {
  return track ? `${track.id}::${track.trackUrl}` : 'idle';
}

export interface UseSyncedLyricsResult {
  lyrics: LyricsDto | undefined;
  isLoading: boolean;
  isFetching: boolean;
  syncedLines: LyricLineDto[];
  plainLines: string[];
  activeIndex: number;
  currentLyricText: string | null;
  nextLyricText: string | null;
  activeManualQuery: string;
  setManualQueryForTrack: (query: string) => void;
}

export function useSyncedLyrics(
  currentTrack: RealtimeQueueItem | null,
  currentTime: number,
  duration: number,
): UseSyncedLyricsResult {
  const trackKey = buildTrackLyricsKey(currentTrack);
  const activeManualQuery = usePlayerClockStore(
    (s) => s.manualQueryByTrack[trackKey] ?? '',
  );
  const setManualQuery = usePlayerClockStore((s) => s.setManualQuery);

  const durationHint =
    duration > 0 ? Math.round(duration / 10) * 10 : (currentTrack?.durationSec ?? 0);

  const { data: lyrics, isLoading, isFetching } = useQuery({
    queryKey: [
      'lyrics',
      currentTrack?.trackUrl ?? '',
      currentTrack?.trackTitle ?? '',
      activeManualQuery,
    ],
    queryFn: () =>
      lyricsService.getLyrics({
        title: currentTrack!.trackTitle,
        durationSec: durationHint > 0 ? durationHint : undefined,
        query: activeManualQuery || undefined,
      }),
    enabled: Boolean(currentTrack?.trackTitle),
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });

  const syncedLines = useMemo(
    () => (lyrics?.mode === 'synced' ? lyrics.lines : []),
    [lyrics],
  );
  const plainLines = useMemo(
    () => (lyrics?.mode === 'plain' ? lyrics.plainLines : []),
    [lyrics],
  );

  const activeIndex = useMemo(() => {
    if (syncedLines.length === 0) return -1;
    const adjustedTime = currentTime + 0.15;
    let idx = -1;
    for (let i = 0; i < syncedLines.length; i++) {
      if (syncedLines[i].timeSec <= adjustedTime) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [syncedLines, currentTime]);

  const { currentLyricText, nextLyricText } = useMemo(() => {
    if (lyrics?.mode === 'synced' && syncedLines.length > 0) {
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

    if (lyrics?.mode === 'plain' && plainLines.length > 0) {
      if (duration <= 0) {
        return {
          currentLyricText: plainLines[0] ?? null,
          nextLyricText: plainLines[1] ?? null,
        };
      }
      const approxIdx = Math.min(
        plainLines.length - 1,
        Math.max(0, Math.floor((currentTime / duration) * plainLines.length)),
      );
      return {
        currentLyricText: plainLines[approxIdx] ?? null,
        nextLyricText: plainLines[approxIdx + 1] ?? null,
      };
    }

    return { currentLyricText: null, nextLyricText: null };
  }, [lyrics?.mode, syncedLines, plainLines, activeIndex, currentTime, duration]);

  const setManualQueryForTrack = (query: string) => {
    if (!currentTrack) return;
    setManualQuery(trackKey, query.trim());
  };

  return {
    lyrics,
    isLoading,
    isFetching,
    syncedLines,
    plainLines,
    activeIndex,
    currentLyricText,
    nextLyricText,
    activeManualQuery,
    setManualQueryForTrack,
  };
}
