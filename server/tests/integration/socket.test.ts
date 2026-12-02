import http from 'http';
import { AddressInfo } from 'net';
import { io as ioc, Socket as ClientSocket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.DIRECT_URL = 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = 'test-jwt-secret-key-minimum-32-chars-long';
process.env.JWT_EXPIRES_IN = '1h';
process.env.CLIENT_URL = 'http://localhost:5173';

const HOST_ID = '11111111-1111-4111-8111-111111111111';
const LISTENER_ID = '22222222-2222-4222-8222-222222222222';
const ROOM_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

const USERS: Record<string, { id: string; username: string; avatarUrl: string | null; role: 'USER'; accountStatus: 'ACTIVE' }> = {
  [HOST_ID]: { id: HOST_ID, username: 'host_user', avatarUrl: null, role: 'USER', accountStatus: 'ACTIVE' },
  [LISTENER_ID]: { id: LISTENER_ID, username: 'listener_user', avatarUrl: null, role: 'USER', accountStatus: 'ACTIVE' },
};

const mockUserRepo = {
  findById: vi.fn(),
  findAuthStatusById: vi.fn(),
};

const mockRoomRepo = {
  findByCode: vi.fn(),
  findById: vi.fn(),
  upsertParticipantJoin: vi.fn(),
  markParticipantLeft: vi.fn(),
  setParticipantMuted: vi.fn(),
  transferHost: vi.fn(),
  closeRoom: vi.fn(),
};

const mockQueueRepo = {
  listByRoom: vi.fn(),
  countWaitingByUser: vi.fn(),
  getNextOrderIndex: vi.fn(),
  addItem: vi.fn(),
  addItemCircularFifo: vi.fn(),
  rotateCircularQueue: vi.fn(),
  removeItemCircularFifo: vi.fn(),
  reorderWaitingItemsCircularFifo: vi.fn(),
  findById: vi.fn(),
  toggleVote: vi.fn(),
  updateStatus: vi.fn(),
  reorderItems: vi.fn(),
  removeItem: vi.fn(),
};

const mockMessageRepo = {
  createMessage: vi.fn(),
  listRecentByRoom: vi.fn(),
};

vi.mock('../../src/repositories/user.repository', () => ({
  userRepository: mockUserRepo,
  UserRepository: vi.fn(() => mockUserRepo),
}));

vi.mock('../../src/repositories/room.repository', () => ({
  roomRepository: mockRoomRepo,
  RoomRepository: vi.fn(() => mockRoomRepo),
}));

vi.mock('../../src/repositories/queue.repository', () => ({
  queueRepository: mockQueueRepo,
  QueueRepository: vi.fn(() => mockQueueRepo),
}));

vi.mock('../../src/repositories/message.repository', () => ({
  messageRepository: mockMessageRepo,
  MessageRepository: vi.fn(() => mockMessageRepo),
}));

vi.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    $disconnect: vi.fn(),
  },
}));

let httpServer: http.Server;
let port: number;
let hostToken: string;
let listenerToken: string;
let ioServer: ReturnType<typeof import('../../src/sockets').createSocketServer>;
let stateStoreRef: typeof import('../../src/sockets').stateStore;

const openClients: ClientSocket[] = [];

function connectClient(token?: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const client = ioc(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      auth: token ? { token } : undefined,
      reconnection: false,
    });
    openClients.push(client);
    client.once('connect', () => resolve(client));
    client.once('connect_error', (err) => reject(err));
  });
}

function buildRoom(overrides: Record<string, unknown> = {}) {
  return {
    id: ROOM_ID,
    roomCode: 'VIBE1234',
    hostId: HOST_ID,
    title: 'Midnight Room',
    genreTag: 'Lo-fi',
    themeId: 'midnight-rain',
    isPrivate: false,
    inviteCode: null,
    status: 'ACTIVE',
    createdAt: new Date(),
    host: { id: HOST_ID, username: 'host_user', avatarUrl: null },
    participants: [
      {
        id: 'p-host',
        roomId: ROOM_ID,
        userId: HOST_ID,
        isMuted: false,
        joinedAt: new Date(Date.now() - 60_000),
        leftAt: null,
        user: { id: HOST_ID, username: 'host_user', avatarUrl: null },
      },
      {
        id: 'p-listener',
        roomId: ROOM_ID,
        userId: LISTENER_ID,
        isMuted: false,
        joinedAt: new Date(Date.now() - 30_000),
        leftAt: null,
        user: { id: LISTENER_ID, username: 'listener_user', avatarUrl: null },
      },
    ],
    ...overrides,
  };
}

beforeAll(async () => {
  const [{ createSocketServer, stateStore }, { signAccessToken }] = await Promise.all([
    import('../../src/sockets'),
    import('../../src/utils/jwt'),
  ]);
  stateStoreRef = stateStore;
  httpServer = http.createServer();
  ioServer = createSocketServer(httpServer, stateStore);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => {
      port = (httpServer.address() as AddressInfo).port;
      resolve();
    });
  });

  hostToken = signAccessToken(HOST_ID, 'USER');
  listenerToken = signAccessToken(LISTENER_ID, 'USER');
});

afterEach(() => {
  for (const c of openClients) {
    if (c.connected) c.disconnect();
  }
  openClients.length = 0;
  stateStoreRef.clearAll();
});

afterAll(async () => {
  await stateStoreRef.disconnect();
  await new Promise<void>((resolve) => ioServer.close(() => resolve()));
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
  mockUserRepo.findById.mockImplementation(async (id: string) => USERS[id] ?? null);
  mockQueueRepo.listByRoom.mockResolvedValue([]);
  mockMessageRepo.listRecentByRoom.mockResolvedValue([]);
  mockMessageRepo.createMessage.mockImplementation(async (data) => ({
    id: `msg-${Date.now()}`,
    ...data,
    createdAt: new Date(),
    user: data.userId ? { id: data.userId, username: USERS[data.userId]?.username ?? 'user', avatarUrl: null } : null,
  }));
});

describe('Socket.IO Authentication Handshake', () => {
  it('rejects connection when JWT is missing', async () => {
    await expect(connectClient()).rejects.toThrow('AUTH_TOKEN_MISSING');
  });

  it('rejects connection when JWT is invalid', async () => {
    await expect(connectClient('invalid.jwt.token')).rejects.toThrow('AUTH_TOKEN_INVALID');
  });
});

describe('room:join (BR-06 Private Invite Code)', () => {
  it('rejects private room join with wrong inviteCode and allows valid inviteCode', async () => {
    const privateRoom = buildRoom({
      isPrivate: true,
      inviteCode: 'SECRET99',
      participants: [
        {
          id: 'p-host',
          roomId: ROOM_ID,
          userId: HOST_ID,
          isMuted: false,
          joinedAt: new Date(),
          leftAt: null,
          user: { id: HOST_ID, username: 'host_user', avatarUrl: null },
        },
      ],
    });
    mockRoomRepo.findByCode.mockResolvedValue(privateRoom);
    mockRoomRepo.upsertParticipantJoin.mockResolvedValue(buildRoom({ isPrivate: true, inviteCode: 'SECRET99' }));

    const listener = await connectClient(listenerToken);

    const wrongAck = await new Promise<{ ok: boolean; error?: { code: string } }>((resolve) => {
      listener.emit('room:join', { roomCode: 'VIBE1234', inviteCode: 'WRONG' }, resolve);
    });
    expect(wrongAck.ok).toBe(false);
    expect(wrongAck.error?.code).toBe('INVALID_INVITE_CODE');

    const okAck = await new Promise<{ ok: boolean; data?: { room: { roomCode: string } } }>((resolve) => {
      listener.emit('room:join', { roomCode: 'VIBE1234', inviteCode: 'SECRET99' }, resolve);
    });
    expect(okAck.ok).toBe(true);
    expect(okAck.data?.room.roomCode).toBe('VIBE1234');
  });
});

describe('BR-01: Host Authority on player:sync & pomodoro:control', () => {
  it('rejects listener player:sync & pomodoro:control, and broadcasts host player:sync with serverTimestamp', async () => {
    const room = buildRoom();
    mockRoomRepo.findByCode.mockResolvedValue(room);
    mockRoomRepo.findById.mockResolvedValue(room);
    mockRoomRepo.upsertParticipantJoin.mockResolvedValue(room);

    const host = await connectClient(hostToken);
    const listener = await connectClient(listenerToken);

    await new Promise((resolve) => host.emit('room:join', { roomCode: 'VIBE1234' }, resolve));
    await new Promise((resolve) => listener.emit('room:join', { roomCode: 'VIBE1234' }, resolve));

    const listenerSyncAck = await new Promise<{ ok: boolean; error?: { code: string } }>((resolve) => {
      listener.emit(
        'player:sync',
        { roomId: ROOM_ID, trackId: 'yt-123', status: 'PLAYING', position: 10, clientTimestamp: Date.now() },
        resolve,
      );
    });
    expect(listenerSyncAck.ok).toBe(false);
    expect(listenerSyncAck.error?.code).toBe('HOST_ONLY');

    const listenerPomoAck = await new Promise<{ ok: boolean; error?: { code: string } }>((resolve) => {
      listener.emit('pomodoro:control', { roomId: ROOM_ID, action: 'START', mode: '25_5' }, resolve);
    });
    expect(listenerPomoAck.ok).toBe(false);
    expect(listenerPomoAck.error?.code).toBe('HOST_ONLY');

    const receivedPromise = new Promise<{ trackId: string; status: string; serverTimestamp: number }>((resolve) => {
      listener.once('player:state_updated', resolve);
    });

    const hostSyncAck = await new Promise<{ ok: boolean }>((resolve) => {
      host.emit(
        'player:sync',
        { roomId: ROOM_ID, trackId: 'yt-123', status: 'PLAYING', position: 42, clientTimestamp: Date.now() },
        resolve,
      );
    });
    expect(hostSyncAck.ok).toBe(true);

    const broadcast = await receivedPromise;
    expect(broadcast.trackId).toBe('yt-123');
    expect(broadcast.status).toBe('PLAYING');
    expect(typeof broadcast.serverTimestamp).toBe('number');
  });
});

describe('BR-03: Collaborative Queue Limit (Host unlimited vs Member max 3 WAITING)', () => {
  it('blocks regular member from adding a 4th WAITING track with QUEUE_LIMIT_REACHED', async () => {
    const room = buildRoom();
    mockRoomRepo.findById.mockResolvedValue(room);
    mockQueueRepo.countWaitingByUser.mockResolvedValue(3);

    const listener = await connectClient(listenerToken);
    const ack = await new Promise<{ ok: boolean; error?: { code: string } }>((resolve) => {
      listener.emit(
        'queue:add',
        { roomId: ROOM_ID, trackUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk' },
        resolve,
      );
    });

    expect(ack.ok).toBe(false);
    expect(ack.error?.code).toBe('QUEUE_LIMIT_REACHED');
    expect(mockQueueRepo.countWaitingByUser).toHaveBeenCalledWith(ROOM_ID, LISTENER_ID);
  });

  it('exempts Host from queue limits, allowing 8+ consecutive tracks into the circular FIFO queue', async () => {
    const room = buildRoom();
    mockRoomRepo.findById.mockResolvedValue(room);
    // Even if countWaitingByUser were >= 3, Host must never be blocked
    mockQueueRepo.countWaitingByUser.mockResolvedValue(99);

    const storedItems: Array<{
      id: string;
      roomId: string;
      addedBy: string;
      sourceType: string;
      trackUrl: string;
      trackTitle: string;
      thumbnailUrl: string | null;
      durationSec: number;
      upvotesCount: number;
      status: 'PLAYING' | 'WAITING';
      orderIndex: number;
      user: { id: string; username: string; avatarUrl: null };
      votes: never[];
    }> = [];

    mockQueueRepo.addItemCircularFifo.mockImplementation(async (data) => {
      const isFirst = storedItems.length === 0;
      const created = {
        id: `00000000-0000-4000-8000-${String(storedItems.length + 1).padStart(12, '0')}`,
        roomId: data.roomId,
        addedBy: data.addedBy,
        sourceType: data.sourceType,
        trackUrl: data.trackUrl,
        trackTitle: data.trackTitle,
        thumbnailUrl: data.thumbnailUrl ?? null,
        durationSec: data.durationSec,
        upvotesCount: 0,
        status: (isFirst ? 'PLAYING' : 'WAITING') as 'PLAYING' | 'WAITING',
        orderIndex: storedItems.length,
        user: { id: HOST_ID, username: 'host_user', avatarUrl: null },
        votes: [],
      };
      storedItems.push(created);
      return {
        added: created,
        autoStarted: isFirst ? created : null,
        items: [...storedItems],
      };
    });

    const host = await connectClient(hostToken);

    for (let i = 1; i <= 8; i++) {
      const vid = `hostTrack${String(i).padStart(2, '0')}`;
      const ack = await new Promise<{
        ok: boolean;
        data?: { items: Array<{ trackTitle: string; status: string }> };
        error?: { code: string };
      }>((resolve) => {
        host.emit(
          'queue:add',
          {
            roomId: ROOM_ID,
            trackUrl: `https://www.youtube.com/watch?v=${vid}`,
            trackTitle: `Host Track #${i}`,
            durationSec: 180 + i,
          },
          resolve,
        );
      });

      expect(ack.ok).toBe(true);
      expect(ack.data?.items).toHaveLength(i);
    }

    expect(mockQueueRepo.countWaitingByUser).not.toHaveBeenCalled();
    expect(storedItems).toHaveLength(8);
    expect(storedItems[0].status).toBe('PLAYING');
    expect(storedItems.slice(1).map((t) => t.trackTitle)).toEqual([
      'Host Track #2',
      'Host Track #3',
      'Host Track #4',
      'Host Track #5',
      'Host Track #6',
      'Host Track #7',
      'Host Track #8',
    ]);
  });
});

describe('BR-07: Chat Rate Limiting (5 msg / 10s) & XSS Filtering', () => {
  it('sanitizes <script> tags and rate-limits the 6th message within 10s', async () => {
    const room = buildRoom();
    mockRoomRepo.findByCode.mockResolvedValue(room);
    mockRoomRepo.findById.mockResolvedValue(room);
    mockRoomRepo.upsertParticipantJoin.mockResolvedValue(room);

    const listener = await connectClient(listenerToken);
    await new Promise((resolve) => listener.emit('room:join', { roomCode: 'VIBE1234' }, resolve));

    const firstAck = await new Promise<{ ok: boolean; data?: { content: string } }>((resolve) => {
      listener.emit('chat:send', { roomId: ROOM_ID, content: '<script>alert(1)</script>Hello chill' }, resolve);
    });
    expect(firstAck.ok).toBe(true);
    expect(firstAck.data?.content).toBe('Hello chill');

    for (let i = 0; i < 4; i++) {
      const ack = await new Promise<{ ok: boolean }>((resolve) => {
        listener.emit('chat:send', { roomId: ROOM_ID, content: `Message ${i + 2}` }, resolve);
      });
      expect(ack.ok).toBe(true);
    }

    const sixthAck = await new Promise<{ ok: boolean; error?: { code: string } }>((resolve) => {
      listener.emit('chat:send', { roomId: ROOM_ID, content: 'Spam message 6' }, resolve);
    });
    expect(sixthAck.ok).toBe(false);
    expect(sixthAck.error?.code).toBe('RATE_LIMITED');
  });
});

describe('BR-02: Auto Host Transfer on room:leave', () => {
  it('transfers Host role to earliest-joined participant when Host leaves intentionally', async () => {
    const roomBeforeLeave = buildRoom();
    const roomAfterLeave = buildRoom({
      participants: [roomBeforeLeave.participants[1]],
    });
    const roomAfterTransfer = buildRoom({
      hostId: LISTENER_ID,
      host: { id: LISTENER_ID, username: 'listener_user', avatarUrl: null },
      participants: [roomBeforeLeave.participants[1]],
    });

    mockRoomRepo.findByCode.mockResolvedValue(roomBeforeLeave);
    mockRoomRepo.upsertParticipantJoin.mockResolvedValue(roomBeforeLeave);
    mockRoomRepo.findById
      .mockResolvedValueOnce(roomBeforeLeave)
      .mockResolvedValueOnce(roomAfterLeave);
    mockRoomRepo.markParticipantLeft.mockResolvedValue(roomAfterLeave);
    mockRoomRepo.transferHost.mockResolvedValue(roomAfterTransfer);

    const host = await connectClient(hostToken);
    const listener = await connectClient(listenerToken);

    await new Promise((resolve) => host.emit('room:join', { roomCode: 'VIBE1234' }, resolve));
    await new Promise((resolve) => listener.emit('room:join', { roomCode: 'VIBE1234' }, resolve));

    const hostChangedPromise = new Promise<{ newHostId: string; newHostUsername: string }>((resolve) => {
      listener.once('room:host_changed', resolve);
    });

    await new Promise((resolve) => host.emit('room:leave', { roomId: ROOM_ID }, resolve));

    const hostChanged = await hostChangedPromise;
    expect(hostChanged.newHostId).toBe(LISTENER_ID);
    expect(hostChanged.newHostUsername).toBe('listener_user');
    expect(mockRoomRepo.transferHost).toHaveBeenCalledWith(ROOM_ID, LISTENER_ID);
  });
});
