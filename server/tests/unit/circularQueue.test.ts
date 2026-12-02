import { beforeEach, describe, expect, it } from 'vitest';
import { QueueItemWithMeta } from '../../src/repositories/queue.repository';
import {
  CircularQueueRepoPort,
  CircularQueueService,
} from '../../src/services/circularQueue.service';
import { RoomStateStore } from '../../src/sockets/state.store';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.DIRECT_URL = 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = 'test-jwt-secret-key-minimum-32-chars-long';

const ROOM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const HOST_ID = '11111111-1111-4111-8111-111111111111';

/**
 * In-memory implementation mirroring QueueRepository's transactional FIFO behavior
 * (`status: 'desc'` -> `PLAYING` first, then `WAITING` strictly by `orderIndex: 'asc'`).
 */
class InMemoryCircularQueueRepo implements CircularQueueRepoPort {
  private rows: QueueItemWithMeta[] = [];
  private seq = 1;

  private sortFifo(items: QueueItemWithMeta[]): QueueItemWithMeta[] {
    return [...items].sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'PLAYING' ? -1 : 1;
      }
      return a.orderIndex - b.orderIndex || a.id.localeCompare(b.id);
    });
  }

  async listByRoom(roomId: string): Promise<QueueItemWithMeta[]> {
    return this.sortFifo(
      this.rows.filter(
        (r) => r.roomId === roomId && (r.status === 'PLAYING' || r.status === 'WAITING'),
      ),
    );
  }

  async addItemCircularFifo(data: {
    roomId: string;
    addedBy: string;
    sourceType: 'YOUTUBE' | 'SOUNDCLOUD' | 'PRESET';
    trackUrl: string;
    trackTitle: string;
    thumbnailUrl?: string | null;
    durationSec: number;
    activeTrackIdFromState?: string | null;
  }) {
    const roomRows = this.rows.filter((r) => r.roomId === data.roomId);
    const maxOrder = roomRows.reduce((m, r) => Math.max(m, r.orderIndex), -1);
    const nextOrderIndex = maxOrder + 1;

    const active = roomRows.filter((r) => r.status === 'PLAYING' || r.status === 'WAITING');
    const playImmediately = active.length === 0;

    const created: QueueItemWithMeta = {
      id: `00000000-0000-4000-8000-${String(this.seq++).padStart(12, '0')}`,
      roomId: data.roomId,
      addedBy: data.addedBy,
      sourceType: data.sourceType,
      trackUrl: data.trackUrl,
      trackTitle: data.trackTitle,
      thumbnailUrl: data.thumbnailUrl ?? null,
      durationSec: data.durationSec,
      upvotesCount: 0,
      status: playImmediately ? 'PLAYING' : 'WAITING',
      orderIndex: nextOrderIndex,
      user: { id: data.addedBy, username: 'host_user', avatarUrl: null },
      votes: [],
    };
    this.rows.push(created);

    const items = await this.listByRoom(data.roomId);
    return {
      added: created,
      autoStarted: playImmediately ? created : null,
      items,
    };
  }

  async rotateCircularQueue(params: { roomId: string; currentTrackId?: string | null }) {
    const active = this.rows
      .filter(
        (r) =>
          r.roomId === params.roomId && (r.status === 'PLAYING' || r.status === 'WAITING'),
      )
      .sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));

    if (active.length === 0) {
      return { previousTrackId: null, nextPlaying: null, items: [] };
    }

    const maxOrder = this.rows
      .filter((r) => r.roomId === params.roomId)
      .reduce((m, r) => Math.max(m, r.orderIndex), 0);
    const nextTailOrder = maxOrder + 1;

    const current =
      (params.currentTrackId
        ? active.find((i) => i.id === params.currentTrackId)
        : undefined) ??
      active.find((i) => i.status === 'PLAYING') ??
      active[0];

    if (active.length === 1) {
      current.orderIndex = nextTailOrder;
      current.status = 'PLAYING';
      return {
        previousTrackId: current.id,
        nextPlaying: current,
        items: [current],
      };
    }

    for (const item of active) {
      if (item.status === 'PLAYING') item.status = 'WAITING';
    }
    current.status = 'WAITING';
    current.orderIndex = nextTailOrder;

    const remaining = active
      .filter((i) => i.id !== current.id)
      .sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));

    const nextHead = remaining[0];
    nextHead.status = 'PLAYING';

    const items = await this.listByRoom(params.roomId);
    return {
      previousTrackId: current.id,
      nextPlaying: nextHead,
      items,
    };
  }

  async removeItemCircularFifo(params: {
    roomId: string;
    queueItemId: string;
    currentTrackId?: string | null;
  }) {
    const idx = this.rows.findIndex(
      (r) => r.id === params.queueItemId && r.roomId === params.roomId,
    );
    if (idx < 0) {
      const items = await this.listByRoom(params.roomId);
      return {
        removed: false,
        removedPlayingTrack: false,
        nextPlaying: items.find((i) => i.status === 'PLAYING') ?? null,
        items,
      };
    }

    const [removedItem] = this.rows.splice(idx, 1);
    const wasPlaying =
      removedItem.status === 'PLAYING' || removedItem.id === params.currentTrackId;

    let nextPlaying: QueueItemWithMeta | null = null;
    if (wasPlaying) {
      const remaining = this.rows
        .filter(
          (r) =>
            r.roomId === params.roomId && (r.status === 'PLAYING' || r.status === 'WAITING'),
        )
        .sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));
      if (remaining[0]) {
        remaining[0].status = 'PLAYING';
        nextPlaying = remaining[0];
      }
    }

    const items = await this.listByRoom(params.roomId);
    return {
      removed: true,
      removedPlayingTrack: wasPlaying,
      nextPlaying: wasPlaying ? nextPlaying : (items.find((i) => i.status === 'PLAYING') ?? null),
      items,
    };
  }

  async reorderWaitingItemsCircularFifo(
    roomId: string,
    orderedItemIds: string[],
  ): Promise<QueueItemWithMeta[]> {
    const roomRows = this.rows.filter((r) => r.roomId === roomId);
    const playingMax = roomRows
      .filter((r) => r.status === 'PLAYING')
      .reduce((m, r) => Math.max(m, r.orderIndex), -1);

    const waiting = roomRows
      .filter((r) => r.status === 'WAITING')
      .sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));

    if (waiting.length === 0) {
      return this.listByRoom(roomId);
    }

    const byId = new Map(waiting.map((w) => [w.id, w]));
    const seen = new Set<string>();
    const reordered: QueueItemWithMeta[] = [];

    for (const id of orderedItemIds) {
      const found = byId.get(id);
      if (found && !seen.has(id)) {
        seen.add(id);
        reordered.push(found);
      }
    }
    for (const w of waiting) {
      if (!seen.has(w.id)) {
        seen.add(w.id);
        reordered.push(w);
      }
    }

    const base = playingMax + 1;
    reordered.forEach((item, idx) => {
      item.orderIndex = base + idx;
    });

    return this.listByRoom(roomId);
  }
}

describe('CircularQueueService — Strict FIFO Rotating Queue', () => {
  let repo: InMemoryCircularQueueRepo;
  let store: RoomStateStore;
  let service: CircularQueueService;

  beforeEach(() => {
    repo = new InMemoryCircularQueueRepo();
    store = new RoomStateStore();
    service = new CircularQueueService(repo, store);
  });

  it('executes full FIFO rotation lifecycle: A -> [B, C] -> B + [C, A] -> C + [A, B] -> add D -> [A, B, D]', async () => {
    // 1. Add Track A into empty room -> immediately plays A
    const addA = await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=trackAAAA11',
      trackTitle: 'Track A',
      durationSec: 180,
    });
    expect(addA.playbackUpdated?.status).toBe('PLAYING');
    expect(addA.playbackUpdated?.trackId).toBe(addA.added.id);
    expect(addA.items.map((i) => `${i.trackTitle}:${i.status}`)).toEqual(['Track A:PLAYING']);

    // 2. Add Track B, then Track C -> A continues playing, waiting queue is strictly [B, C]
    const addB = await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=trackBBBB22',
      trackTitle: 'Track B',
      durationSec: 200,
    });
    expect(addB.playbackUpdated).toBeNull();

    const addC = await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'SOUNDCLOUD',
      trackUrl: 'https://soundcloud.com/artist/track-c',
      trackTitle: 'Track C',
      durationSec: 210,
    });
    expect(addC.playbackUpdated).toBeNull();

    const waitingAfterAddBC = addC.items
      .filter((i) => i.status === 'WAITING')
      .map((i) => i.trackTitle);
    expect(waitingAfterAddBC).toEqual(['Track B', 'Track C']);

    // 3. Track A finishes -> B plays next, A moves to tail -> waiting queue is [C, A]
    const step3 = await service.advanceCircularQueue(ROOM_ID, {
      reason: 'ENDED',
      expectedTrackId: addA.added.id,
    });
    expect(step3.rotated).toBe(true);
    expect(step3.playbackState.trackId).toBe(addB.added.id);
    expect(step3.playbackState.position).toBe(0);
    expect(step3.items[0].trackTitle).toBe('Track B');
    expect(step3.items[0].status).toBe('PLAYING');
    expect(step3.items.filter((i) => i.status === 'WAITING').map((i) => i.trackTitle)).toEqual([
      'Track C',
      'Track A',
    ]);

    // 4. Track B finishes -> C plays next, B moves to tail -> waiting queue is [A, B]
    const step4 = await service.advanceCircularQueue(ROOM_ID, {
      reason: 'ENDED',
      expectedTrackId: addB.added.id,
    });
    expect(step4.rotated).toBe(true);
    expect(step4.playbackState.trackId).toBe(addC.added.id);
    expect(step4.items[0].trackTitle).toBe('Track C');
    expect(step4.items.filter((i) => i.status === 'WAITING').map((i) => i.trackTitle)).toEqual([
      'Track A',
      'Track B',
    ]);

    // 5. While C is playing, add Track D -> waiting queue becomes [A, B, D]
    const addD = await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=trackDDDD44',
      trackTitle: 'Track D',
      durationSec: 195,
    });
    expect(addD.items[0].trackTitle).toBe('Track C');
    expect(addD.items.filter((i) => i.status === 'WAITING').map((i) => i.trackTitle)).toEqual([
      'Track A',
      'Track B',
      'Track D',
    ]);
  });

  it('loops cleanly when room has only 1 track A and blocks duplicate ENDED bursts from double-skipping', async () => {
    // Single track A in room
    const { added: trackA } = await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=soloTrack11',
      trackTitle: 'Solo Track A',
      durationSec: 180,
    });

    const singleLoop = await service.advanceCircularQueue(ROOM_ID, {
      reason: 'ENDED',
      expectedTrackId: trackA.id,
    });
    expect(singleLoop.rotated).toBe(true);
    expect(singleLoop.playbackState.trackId).toBe(trackA.id);
    expect(singleLoop.playbackState.status).toBe('PLAYING');
    expect(singleLoop.playbackState.position).toBe(0);
    expect(singleLoop.items).toHaveLength(1);

    // Clear cooldown and add Track B + Track C to test concurrent duplicate ENDED burst
    service.clearGuards();
    const { added: trackB } = await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=trackBBBB22',
      trackTitle: 'Track B',
      durationSec: 180,
    });
    await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=trackCCCC33',
      trackTitle: 'Track C',
      durationSec: 180,
    });

    // Fire two simultaneous ENDED events for trackA -> must only advance ONCE to Track B (never jump to C)
    const [firstEnded, duplicateEnded] = await Promise.all([
      service.advanceCircularQueue(ROOM_ID, { reason: 'ENDED', expectedTrackId: trackA.id }),
      service.advanceCircularQueue(ROOM_ID, { reason: 'ENDED', expectedTrackId: trackA.id }),
    ]);

    expect(firstEnded.rotated).toBe(true);
    expect(duplicateEnded.rotated).toBe(false);
    const currentPlayback = await store.getPlaybackState(ROOM_ID);
    expect(currentPlayback.trackId).toBe(trackB.id);
  });

  it('supports unlimited bulk track additions (10+ tracks) by Host while preserving strict FIFO rotation', async () => {
    for (let i = 1; i <= 10; i++) {
      await service.addTrack({
        roomId: ROOM_ID,
        addedBy: HOST_ID,
        sourceType: 'YOUTUBE',
        trackUrl: `https://www.youtube.com/watch?v=bulkHost${String(i).padStart(3, '0')}`,
        trackTitle: `Playlist #${i}`,
        durationSec: 200,
      });
    }

    const initialList = await repo.listByRoom(ROOM_ID);
    expect(initialList).toHaveLength(10);
    expect(initialList[0].trackTitle).toBe('Playlist #1');
    expect(initialList[0].status).toBe('PLAYING');
    expect(initialList.slice(1).map((t) => t.trackTitle)).toEqual([
      'Playlist #2',
      'Playlist #3',
      'Playlist #4',
      'Playlist #5',
      'Playlist #6',
      'Playlist #7',
      'Playlist #8',
      'Playlist #9',
      'Playlist #10',
    ]);

    const afterSkip = await service.advanceCircularQueue(ROOM_ID, {
      reason: 'SKIP',
      expectedTrackId: initialList[0].id,
    });
    expect(afterSkip.items[0].trackTitle).toBe('Playlist #2');
    expect(afterSkip.items[afterSkip.items.length - 1].trackTitle).toBe('Playlist #1');
  });

  it('reorders WAITING queue via drag-and-drop ([A, B, C] -> [B, C, A]) without touching PLAYING track and plays B on next SKIP', async () => {
    // Seed Now Playing (Track X) + Waiting [Track A, Track B, Track C]
    const { added: trackX } = await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=nowPlayingX1',
      trackTitle: 'Now Playing X',
      durationSec: 180,
    });
    const { added: trackA } = await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=waitingTrkA1',
      trackTitle: 'Track A',
      durationSec: 180,
    });
    const { added: trackB } = await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=waitingTrkB2',
      trackTitle: 'Track B',
      durationSec: 180,
    });
    const { added: trackC } = await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=waitingTrkC3',
      trackTitle: 'Track C',
      durationSec: 180,
    });
    // Also add Track D concurrently (omitted from client's drag payload -> must stay safely at tail)
    const { added: trackD } = await service.addTrack({
      roomId: ROOM_ID,
      addedBy: HOST_ID,
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=waitingTrkD4',
      trackTitle: 'Track D',
      durationSec: 180,
    });

    // Drag-and-drop Waiting items to [B, C, A] (even if client accidentally passed trackX.id, it is ignored)
    const reordered = await service.reorderWaitingQueue(ROOM_ID, [
      trackX.id,
      trackB.id,
      trackC.id,
      trackA.id,
    ]);

    expect(reordered.items[0].id).toBe(trackX.id);
    expect(reordered.items[0].status).toBe('PLAYING');
    expect(reordered.items.slice(1).map((i) => i.id)).toEqual([
      trackB.id,
      trackC.id,
      trackA.id,
      trackD.id,
    ]);

    // Next SKIP must promote Track B (the new #01 FIFO head) and rotate X to the very end
    const afterSkip = await service.advanceCircularQueue(ROOM_ID, {
      reason: 'SKIP',
      expectedTrackId: trackX.id,
    });

    expect(afterSkip.playbackState.trackId).toBe(trackB.id);
    expect(afterSkip.items[0].trackTitle).toBe('Track B');
    expect(afterSkip.items[0].status).toBe('PLAYING');
    expect(afterSkip.items.slice(1).map((i) => i.trackTitle)).toEqual([
      'Track C',
      'Track A',
      'Track D',
      'Now Playing X',
    ]);
  });
});
