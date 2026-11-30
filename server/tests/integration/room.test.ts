import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.DIRECT_URL = 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = 'test-jwt-secret-key-minimum-32-chars-long';
process.env.JWT_EXPIRES_IN = '1h';
process.env.BCRYPT_SALT_ROUNDS = '10';
process.env.CLIENT_URL = 'http://localhost:5173';

const HOST_ID = '11111111-1111-1111-1111-111111111111';
const LISTENER_ID = '22222222-2222-2222-2222-222222222222';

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

vi.mock('../../src/repositories/user.repository', () => ({
  userRepository: mockUserRepo,
  UserRepository: vi.fn(() => mockUserRepo),
}));

vi.mock('../../src/repositories/room.repository', () => ({
  roomRepository: mockRoomRepo,
  RoomRepository: vi.fn(() => mockRoomRepo),
}));

vi.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    $disconnect: vi.fn(),
  },
}));

let app: typeof import('../../src/app').default;
let hostToken: string;
let listenerToken: string;

function buildMockRoom(overrides: Record<string, unknown> = {}) {
  return {
    id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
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
        roomId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        userId: HOST_ID,
        isMuted: false,
        joinedAt: new Date(),
        leftAt: null,
        user: { id: HOST_ID, username: 'host_user', avatarUrl: null },
      },
    ],
    ...overrides,
  };
}

beforeAll(async () => {
  const [{ default: loadedApp }, { signAccessToken }] = await Promise.all([
    import('../../src/app'),
    import('../../src/utils/jwt'),
  ]);
  app = loadedApp;
  hostToken = signAccessToken(HOST_ID, 'USER');
  listenerToken = signAccessToken(LISTENER_ID, 'USER');
});

beforeEach(() => {
  vi.clearAllMocks();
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
  it('returns only public active rooms (BR-06) with pagination', async () => {
    mockRoomRepo.listPublicActiveRooms.mockResolvedValue({
      rooms: [buildMockRoom({ isPrivate: false })],
      total: 1,
    });

    const res = await request(app).get('/api/rooms?genre=Lo-fi&page=1&limit=10');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.rooms).toHaveLength(1);
    expect(res.body.data.rooms[0].isPrivate).toBe(false);
    expect(res.body.data.rooms[0]).not.toHaveProperty('inviteCode');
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
