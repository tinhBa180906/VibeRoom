import { QueueSourceType } from '@prisma/client';
import { queueRepository, QueueItemWithMeta } from '../repositories/queue.repository';
import { RoomStateStore, stateStore } from '../sockets/state.store';
import { PlaybackState } from '../sockets/types';

export interface CircularQueueRepoPort {
  listByRoom(roomId: string): Promise<QueueItemWithMeta[]>;
  addItemCircularFifo(data: {
    roomId: string;
    addedBy: string;
    sourceType: QueueSourceType;
    trackUrl: string;
    trackTitle: string;
    thumbnailUrl?: string | null;
    durationSec: number;
    activeTrackIdFromState?: string | null;
  }): Promise<{
    added: QueueItemWithMeta;
    autoStarted: QueueItemWithMeta | null;
    items: QueueItemWithMeta[];
  }>;
  rotateCircularQueue(params: {
    roomId: string;
    currentTrackId?: string | null;
  }): Promise<{
    previousTrackId: string | null;
    nextPlaying: QueueItemWithMeta | null;
    items: QueueItemWithMeta[];
  }>;
  removeItemCircularFifo(params: {
    roomId: string;
    queueItemId: string;
    currentTrackId?: string | null;
  }): Promise<{
    removed: boolean;
    removedPlayingTrack: boolean;
    nextPlaying: QueueItemWithMeta | null;
    items: QueueItemWithMeta[];
  }>;
  reorderWaitingItemsCircularFifo(
    roomId: string,
    orderedItemIds: string[],
  ): Promise<QueueItemWithMeta[]>;
}

const ENDED_DEDUPE_COOLDOWN_MS = 1500;
const SKIP_DEDUPE_COOLDOWN_MS = 300;

export class CircularQueueService {
  private readonly roomLocks = new Map<string, Promise<unknown>>();
  private readonly lastAdvanceMap = new Map<
    string,
    { fromTrackId: string; toTrackId: string | null; timestamp: number }
  >();

  constructor(
    private readonly repo: CircularQueueRepoPort = queueRepository,
    private readonly store: RoomStateStore = stateStore,
  ) {}

  clearGuards(): void {
    this.lastAdvanceMap.clear();
  }

  private async runExclusive<T>(roomId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.roomLocks.get(roomId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => gate, () => gate);
    this.roomLocks.set(roomId, chained);

    await previous.catch(() => undefined);
    try {
      return await task();
    } finally {
      release();
      if (this.roomLocks.get(roomId) === chained) {
        this.roomLocks.delete(roomId);
      }
    }
  }

  async addTrack(params: {
    roomId: string;
    addedBy: string;
    sourceType: QueueSourceType;
    trackUrl: string;
    trackTitle: string;
    thumbnailUrl?: string | null;
    durationSec: number;
  }): Promise<{
    added: QueueItemWithMeta;
    items: QueueItemWithMeta[];
    playbackUpdated: PlaybackState | null;
  }> {
    return this.runExclusive(params.roomId, async () => {
      const currentPlayback = await this.store.getPlaybackState(params.roomId);
      const { added, autoStarted, items } = await this.repo.addItemCircularFifo({
        ...params,
        activeTrackIdFromState: currentPlayback.trackId,
      });

      let playbackUpdated: PlaybackState | null = null;
      if (autoStarted) {
        playbackUpdated = {
          trackId: autoStarted.id,
          status: 'PLAYING',
          position: 0,
          serverTimestamp: Date.now(),
        };
        await this.store.setPlaybackState(params.roomId, playbackUpdated);
      }

      return { added, items, playbackUpdated };
    });
  }

  async advanceCircularQueue(
    roomId: string,
    options: {
      reason: 'ENDED' | 'SKIP';
      expectedTrackId?: string | null;
    },
  ): Promise<{
    rotated: boolean;
    items: QueueItemWithMeta[];
    playbackState: PlaybackState;
  }> {
    return this.runExclusive(roomId, async () => {
      const now = Date.now();
      const currentPlayback = await this.store.getPlaybackState(roomId);
      const lastAdvance = this.lastAdvanceMap.get(roomId);

      // Guard 1: Duplicate ENDED/SKIP burst within cooldown for the exact same trackId
      if (options.expectedTrackId && lastAdvance) {
        const cooldownMs =
          options.reason === 'ENDED' ? ENDED_DEDUPE_COOLDOWN_MS : SKIP_DEDUPE_COOLDOWN_MS;
        if (
          lastAdvance.fromTrackId === options.expectedTrackId &&
          now - lastAdvance.timestamp < cooldownMs
        ) {
          const items = await this.repo.listByRoom(roomId);
          return {
            rotated: false,
            items,
            playbackState: currentPlayback,
          };
        }
      }

      // Guard 2: Stale ENDED event for a track that is no longer the active playing track
      if (
        options.reason === 'ENDED' &&
        options.expectedTrackId &&
        currentPlayback.trackId &&
        currentPlayback.trackId !== options.expectedTrackId
      ) {
        const items = await this.repo.listByRoom(roomId);
        return {
          rotated: false,
          items,
          playbackState: currentPlayback,
        };
      }

      const { previousTrackId, nextPlaying, items } = await this.repo.rotateCircularQueue({
        roomId,
        currentTrackId: options.expectedTrackId ?? currentPlayback.trackId,
      });

      const nextPlayback: PlaybackState = nextPlaying
        ? {
            trackId: nextPlaying.id,
            status: 'PLAYING',
            position: 0,
            serverTimestamp: Date.now(),
          }
        : {
            trackId: null,
            status: 'PAUSED',
            position: 0,
            serverTimestamp: Date.now(),
          };

      await this.store.setPlaybackState(roomId, nextPlayback);

      if (previousTrackId) {
        this.lastAdvanceMap.set(roomId, {
          fromTrackId: previousTrackId,
          toTrackId: nextPlaying?.id ?? null,
          timestamp: Date.now(),
        });
      }

      return {
        rotated: Boolean(previousTrackId),
        items,
        playbackState: nextPlayback,
      };
    });
  }

  async removeTrack(
    roomId: string,
    queueItemId: string,
  ): Promise<{
    removed: boolean;
    items: QueueItemWithMeta[];
    playbackUpdated: PlaybackState | null;
  }> {
    return this.runExclusive(roomId, async () => {
      const currentPlayback = await this.store.getPlaybackState(roomId);
      const { removed, removedPlayingTrack, nextPlaying, items } =
        await this.repo.removeItemCircularFifo({
          roomId,
          queueItemId,
          currentTrackId: currentPlayback.trackId,
        });

      let playbackUpdated: PlaybackState | null = null;
      if (removed && removedPlayingTrack) {
        playbackUpdated = nextPlaying
          ? {
              trackId: nextPlaying.id,
              status: 'PLAYING',
              position: 0,
              serverTimestamp: Date.now(),
            }
          : {
              trackId: null,
              status: 'PAUSED',
              position: 0,
              serverTimestamp: Date.now(),
            };
        await this.store.setPlaybackState(roomId, playbackUpdated);
      }

      return { removed, items, playbackUpdated };
    });
  }

  async reorderWaitingQueue(
    roomId: string,
    orderedItemIds: string[],
  ): Promise<{ items: QueueItemWithMeta[] }> {
    return this.runExclusive(roomId, async () => {
      const items = await this.repo.reorderWaitingItemsCircularFifo(roomId, orderedItemIds);
      return { items };
    });
  }
}

export const circularQueueService = new CircularQueueService();
