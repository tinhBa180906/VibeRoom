import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.DIRECT_URL = 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = 'test-jwt-secret-key-minimum-32-chars-long';
process.env.JWT_EXPIRES_IN = '1h';
process.env.BCRYPT_SALT_ROUNDS = '10';
process.env.CLIENT_URL = 'http://localhost:5173';

const HOST_ID = '11111111-1111-4111-8111-111111111111';
const LISTENER_ID = '22222222-2222-4222-8222-222222222222';
const ACTIVE_PRESET_ID = '77777777-7777-4777-8777-777777777777';
const INACTIVE_PRESET_ID = '88888888-8888-4888-8888-888888888888';

const mockUserRepo = {
  findAuthStatusById: vi.fn(),
  findById: vi.fn(),
  findByEmail: vi.fn(),
  findByUsername: vi.fn(),
  findByEmailOrUsername: vi.fn(),
  createUser: vi.fn(),
  updateUserStatusNote: vi.fn(),
  updateAvatar: vi.fn(),
};

const mockRoomRepo = {
  createRoom: vi.fn(),
  findByCode: vi.fn(),
  listPublicActiveRooms: vi.fn(),
  findPublicActiveRoomsForQuickMatch: vi.fn(),
  updateRoomByHost: vi.fn(),
};

const mockPresetRepo = {
  findById: vi.fn(),
  listActive: vi.fn(),
  listAll: vi.fn(),
};

const mockQueueRepo = {
  addItem: vi.fn(),
  listByRoom: vi.fn(),
};

vi.mock('../../src/repositories/user.repository', () => ({
  userRepository: mockUserRepo,
  UserRepository: vi.fn(() => mockUserRepo),
}));

vi.mock('../../src/repositories/room.repository', () => ({
  roomRepository: mockRoomRepo,
  RoomRepository: vi.fn(() => mockRoomRepo),
}));

vi.mock('../../src/repositories/preset.repository', () => ({
  presetRepository: mockPresetRepo,
  PresetRepository: vi.fn(() => mockPresetRepo),
}));

vi.mock('../../src/repositories/queue.repository', () => ({
  queueRepository: mockQueueRepo,
  QueueRepository: vi.fn(() => mockQueueRepo),
}));

vi.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    $disconnect: vi.fn(),
  },
}));

let app: typeof import('../../src/app').default;
let stateStoreRef: typeof import('../../src/sockets/state.store').stateStore;
let hostToken: string;
let listenerToken: string;

function buildMockRoom(overrides: Record<string, unknown> = {}) {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    roomCode: 'VIBE1234',
    hostId: HOST_ID,
    title: 'Midnight Lo-fi Room',
    genreTag: 'Lo-fi',
    themeId: 'midnight-rain',
    isPrivate: false,
    inviteCode: null,
    status: 'ACTIVE',
    createdAt: new Date(),
    host: { id: HOST_ID, username: 'host_user', avatarUrl: null },
    participants: [
      {
        id: 'p-1',
        roomId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        userId: HOST_ID,
        isMuted: false,
        joinedAt: new Date(),
        leftAt: null,
        user: { id: HOST_ID, username: 'host_user', avatarUrl: null },
      },
    ],
    queueItems: [],
    ...overrides,
  };
}

beforeAll(async () => {
  const [{ default: loadedApp }, { signAccessToken }, { stateStore }] = await Promise.all([
    import('../../src/app'),
    import('../../src/utils/jwt'),
    import('../../src/sockets/state.store'),
  ]);
  app = loadedApp;
  stateStoreRef = stateStore;
  hostToken = signAccessToken(HOST_ID, 'USER');
  listenerToken = signAccessToken(LISTENER_ID, 'USER');
});

beforeEach(() => {
  vi.clearAllMocks();
  stateStoreRef.clearAll();
  mockUserRepo.findAuthStatusById.mockImplementation(async (id: string) => ({
    id,
    role: 'USER',
    accountStatus: 'ACTIVE',
  }));
});

describe('POST /api/rooms', () => {
  it('creates a public room, generates roomCode, and strips HTML tags from title', async () => {
    mockRoomRepo.findByCode.mockResolvedValue(null);
    mockRoomRepo.createRoom.mockImplementation(async (data) =>
      buildMockRoom({
        roomCode: data.roomCode,
        title: data.title,
        genreTag: data.genreTag,
        themeId: data.themeId,
        isPrivate: data.isPrivate,
        inviteCode: data.inviteCode,
      }),
    );

    const res = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({
        title: '<b>Midnight</b> Chill',
        genreTag: 'Lo-fi',
        themeId: 'midnight-rain',
        isPrivate: false,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.room.title).toBe('Midnight Chill');
    expect(res.body.data.room.roomCode).toMatch(/^[A-Z2-9]{8}$/);
    expect(res.body.data.room.inviteCode).toBeNull();
    expect(res.body.data.room.isHost).toBe(true);
    expect(res.body.data.room.currentTrack).toBeNull();
  });

  it('creates a private room and generates inviteCode', async () => {
    mockRoomRepo.findByCode.mockResolvedValue(null);
    mockRoomRepo.createRoom.mockImplementation(async (data) =>
      buildMockRoom({
        roomCode: data.roomCode,
        title: data.title,
        isPrivate: true,
        inviteCode: data.inviteCode,
      }),
    );

    const res = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({
        title: 'Private Study Room',
        genreTag: 'Deep Focus',
        themeId: 'focus-blue',
        isPrivate: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.room.isPrivate).toBe(true);
    expect(res.body.data.room.inviteCode).toMatch(/^[A-Z2-9]{8}$/);
  });

  it('creates a room with presetTrackId and seeds the preset track into queue_items', async () => {
    mockPresetRepo.findById.mockResolvedValue({
      id: ACTIVE_PRESET_ID,
      createdBy: HOST_ID,
      title: 'Lofi Hip Hop Radio',
      genreTag: 'Lo-fi',
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
      thumbnailUrl: null,
      isActive: true,
    });
    mockRoomRepo.findByCode.mockResolvedValue(null);
    mockRoomRepo.createRoom.mockImplementation(async (data) =>
      buildMockRoom({
        roomCode: data.roomCode,
        title: data.title,
        genreTag: data.genreTag,
        themeId: data.themeId,
        isPrivate: data.isPrivate,
      }),
    );
    mockQueueRepo.addItem.mockImplementation(async (item) => ({
      id: '99999999-9999-4999-8999-999999999999',
      ...item,
      upvotesCount: 0,
      status: item.status ?? 'PLAYING',
    }));

    const res = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({
        title: 'Phòng Lo-fi của host_user',
        genreTag: 'Lo-fi',
        themeId: 'midnight-rain',
        isPrivate: false,
        presetTrackId: ACTIVE_PRESET_ID,
      });

    expect(res.status).toBe(201);
    expect(mockPresetRepo.findById).toHaveBeenCalledWith(ACTIVE_PRESET_ID);
    expect(mockQueueRepo.addItem).toHaveBeenCalledWith(
      expect.objectContaining({
        addedBy: HOST_ID,
        sourceType: 'YOUTUBE',
        trackUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
        trackTitle: 'Lofi Hip Hop Radio',
        thumbnailUrl: 'https://i.ytimg.com/vi/jfKfPfyJRdk/maxresdefault.jpg',
        status: 'PLAYING',
        orderIndex: 0,
      }),
    );
    expect(res.body.data.room.currentTrack).toEqual({
      title: 'Lofi Hip Hop Radio',
      thumbnailUrl: 'https://i.ytimg.com/vi/jfKfPfyJRdk/maxresdefault.jpg',
      trackUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
      source: 'YOUTUBE',
      isPlaying: true,
    });
  });

  it('returns 404 PRESET_NOT_FOUND when presetTrackId does not exist or is inactive', async () => {
    mockPresetRepo.findById.mockResolvedValueOnce(null);

    const resMissing = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({
        title: 'Phòng nhạc mẫu lỗi',
        genreTag: 'Lo-fi',
        themeId: 'midnight-rain',
        isPrivate: false,
        presetTrackId: ACTIVE_PRESET_ID,
      });

    expect(resMissing.status).toBe(404);
    expect(resMissing.body.code).toBe('PRESET_NOT_FOUND');
    expect(mockRoomRepo.createRoom).not.toHaveBeenCalled();

    mockPresetRepo.findById.mockResolvedValueOnce({
      id: INACTIVE_PRESET_ID,
      createdBy: HOST_ID,
      title: 'Hidden Preset',
      genreTag: 'Indie',
      sourceType: 'SOUNDCLOUD',
      trackUrl: 'https://soundcloud.com/artist/hidden',
      thumbnailUrl: null,
      isActive: false,
    });

    const resInactive = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({
        title: 'Phòng nhạc mẫu ẩn',
        genreTag: 'Indie',
        themeId: 'saigon-night',
        isPrivate: false,
        presetTrackId: INACTIVE_PRESET_ID,
      });

    expect(resInactive.status).toBe(404);
    expect(resInactive.body.code).toBe('PRESET_NOT_FOUND');
    expect(mockRoomRepo.createRoom).not.toHaveBeenCalled();
  });

  it('rejects title shorter than 3 chars with 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({
        title: 'ab',
        genreTag: 'Lo-fi',
        themeId: 'midnight-rain',
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/rooms', () => {
  it('returns only public active rooms (BR-06) with pagination and currentTrack enrichment', async () => {
    const roomWithYoutube = buildMockRoom({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      roomCode: 'LIVE1111',
      isPrivate: false,
      queueItems: [
        {
          id: 'q-1',
          trackTitle: 'Midnight City Beats',
          trackUrl: 'https://youtu.be/5qap5aO4i9A',
          thumbnailUrl: null,
          sourceType: 'YOUTUBE',
          status: 'PLAYING',
          orderIndex: 0,
        },
      ],
    });
    const emptyRoom = buildMockRoom({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      roomCode: 'IDLE2222',
      isPrivate: false,
      queueItems: [],
    });

    mockRoomRepo.listPublicActiveRooms.mockResolvedValue({
      rooms: [roomWithYoutube, emptyRoom],
      total: 2,
    });

    const res = await request(app).get('/api/rooms?genre=Lo-fi&page=1&limit=10');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.rooms).toHaveLength(2);
    expect(res.body.data.rooms[0].isPrivate).toBe(false);
    expect(res.body.data.rooms[0]).not.toHaveProperty('inviteCode');
    expect(res.body.data.rooms[0].currentTrack).toEqual({
      title: 'Midnight City Beats',
      thumbnailUrl: 'https://i.ytimg.com/vi/5qap5aO4i9A/maxresdefault.jpg',
      trackUrl: 'https://youtu.be/5qap5aO4i9A',
      source: 'YOUTUBE',
      isPlaying: true,
    });
    expect(res.body.data.rooms[1].currentTrack).toBeNull();
    expect(mockRoomRepo.listPublicActiveRooms).toHaveBeenCalledWith({
      search: undefined,
      genre: 'Lo-fi',
      page: 1,
      limit: 10,
    });
  });
});

describe('GET /api/rooms/:roomCode', () => {
  it('blocks listener from private room when inviteCode is missing or invalid (BR-06)', async () => {
    mockRoomRepo.findByCode.mockResolvedValue(
      buildMockRoom({ isPrivate: true, inviteCode: 'SECRET99' }),
    );

    const resMissing = await request(app)
      .get('/api/rooms/VIBE1234')
      .set('Authorization', `Bearer ${listenerToken}`);

    expect(resMissing.status).toBe(403);
    expect(resMissing.body.code).toBe('INVALID_INVITE_CODE');

    const resWrong = await request(app)
      .get('/api/rooms/VIBE1234?inviteCode=WRONG123')
      .set('Authorization', `Bearer ${listenerToken}`);

    expect(resWrong.status).toBe(403);
    expect(resWrong.body.code).toBe('INVALID_INVITE_CODE');
  });

  it('allows listener into private room when inviteCode matches and hides inviteCode from listener', async () => {
    mockRoomRepo.findByCode.mockResolvedValue(
      buildMockRoom({ isPrivate: true, inviteCode: 'SECRET99' }),
    );

    const res = await request(app)
      .get('/api/rooms/VIBE1234?inviteCode=SECRET99')
      .set('Authorization', `Bearer ${listenerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.room.isHost).toBe(false);
    expect(res.body.data.room).not.toHaveProperty('inviteCode');
  });
});

describe('PATCH /api/rooms/:roomCode', () => {
  it('forbids non-host listener from updating room (BR-01 -> 403)', async () => {
    mockRoomRepo.findByCode.mockResolvedValue(buildMockRoom());

    const res = await request(app)
      .patch('/api/rooms/VIBE1234')
      .set('Authorization', `Bearer ${listenerToken}`)
      .send({ title: 'Hacked Title' });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('HOST_ONLY');
  });

  it('allows host to update room metadata (200)', async () => {
    mockRoomRepo.findByCode.mockResolvedValue(buildMockRoom());
    mockRoomRepo.updateRoomByHost.mockResolvedValue(
      buildMockRoom({ title: 'Updated Chill Room' }),
    );

    const res = await request(app)
      .patch('/api/rooms/VIBE1234')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ title: 'Updated Chill Room' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.room.title).toBe('Updated Chill Room');
  });
});

describe('GET /api/rooms/quick-match', () => {
  it('returns 404 NO_AVAILABLE_ROOM when no public rooms have space', async () => {
    mockRoomRepo.findPublicActiveRoomsForQuickMatch.mockResolvedValue([]);

    const res = await request(app)
      .get('/api/rooms/quick-match')
      .set('Authorization', `Bearer ${listenerToken}`);

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NO_AVAILABLE_ROOM');
  });
});
