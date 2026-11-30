import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.DIRECT_URL = 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = 'test-jwt-secret-key-minimum-32-chars-long';
process.env.JWT_EXPIRES_IN = '1h';
process.env.CLIENT_URL = 'http://localhost:5173';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const TRACK_ID = '33333333-3333-4333-8333-333333333333';
const FRIENDSHIP_ID = '44444444-4444-4444-8444-444444444444';

const mockUserRepo = {
  findAuthStatusById: vi.fn(),
  findById: vi.fn(),
};

const mockSavedTrackRepo = {
  listByUser: vi.fn(),
  findByUserAndUrl: vi.fn(),
  create: vi.fn(),
  deleteByIdAndUser: vi.fn(),
};

const mockFriendRepo = {
  searchActiveUsers: vi.fn(),
  findById: vi.fn(),
  findBetweenUsers: vi.fn(),
  listByUser: vi.fn(),
  createRequest: vi.fn(),
  acceptRequest: vi.fn(),
  deleteByIdAndParticipant: vi.fn(),
};

const mockPresetRepo = {
  listActive: vi.fn(),
};

vi.mock('../../src/repositories/user.repository', () => ({
  userRepository: mockUserRepo,
  UserRepository: vi.fn(() => mockUserRepo),
}));

vi.mock('../../src/repositories/savedTrack.repository', () => ({
  savedTrackRepository: mockSavedTrackRepo,
  SavedTrackRepository: vi.fn(() => mockSavedTrackRepo),
}));

vi.mock('../../src/repositories/friend.repository', () => ({
  friendRepository: mockFriendRepo,
  FriendRepository: vi.fn(() => mockFriendRepo),
}));

vi.mock('../../src/repositories/preset.repository', () => ({
  presetRepository: mockPresetRepo,
  PresetRepository: vi.fn(() => mockPresetRepo),
}));

vi.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    $disconnect: vi.fn(),
  },
}));

let app: typeof import('../../src/app').default;
let tokenA: string;
let tokenB: string;

beforeAll(async () => {
  const [{ default: loadedApp }, { signAccessToken }] = await Promise.all([
    import('../../src/app'),
    import('../../src/utils/jwt'),
  ]);
  app = loadedApp;
  tokenA = signAccessToken(USER_A, 'USER');
  tokenB = signAccessToken(USER_B, 'USER');
});

beforeEach(() => {
  vi.clearAllMocks();
  mockUserRepo.findAuthStatusById.mockImplementation(async (id: string) => ({
    id,
    role: 'USER',
    accountStatus: 'ACTIVE',
  }));
});

describe('Saved Tracks API (/api/saved-tracks)', () => {
  it('saves a track (201) and rejects duplicate trackUrl with 409 ALREADY_SAVED', async () => {
    const payload = {
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
      trackTitle: 'Lofi Hip Hop Radio',
    };

    mockSavedTrackRepo.findByUserAndUrl.mockResolvedValueOnce(null);
    mockSavedTrackRepo.create.mockResolvedValueOnce({
      id: TRACK_ID,
      userId: USER_A,
      ...payload,
      thumbnailUrl: null,
      savedAt: new Date().toISOString(),
    });

    const createRes = await request(app)
      .post('/api/saved-tracks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(payload);
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.track.id).toBe(TRACK_ID);

    mockSavedTrackRepo.findByUserAndUrl.mockResolvedValueOnce({ id: TRACK_ID });
    const dupRes = await request(app)
      .post('/api/saved-tracks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(payload);
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('ALREADY_SAVED');
  });

  it('allows owner to delete saved track (200) and blocks non-owner (404)', async () => {
    mockSavedTrackRepo.deleteByIdAndUser.mockResolvedValueOnce(true);
    const ownerRes = await request(app)
      .delete(`/api/saved-tracks/${TRACK_ID}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(ownerRes.status).toBe(200);

    mockSavedTrackRepo.deleteByIdAndUser.mockResolvedValueOnce(false);
    const otherRes = await request(app)
      .delete(`/api/saved-tracks/${TRACK_ID}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(otherRes.status).toBe(404);
    expect(otherRes.body.code).toBe('SAVED_TRACK_NOT_FOUND');
  });
});

describe('Friendships API (/api/friends)', () => {
  it('blocks self-friend request (400) and duplicate request in either direction (409)', async () => {
    const selfRes = await request(app)
      .post('/api/friends/request')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ addresseeId: USER_A });
    expect(selfRes.status).toBe(400);
    expect(selfRes.body.code).toBe('CANNOT_ADD_SELF');

    mockFriendRepo.findBetweenUsers.mockResolvedValueOnce({
      id: FRIENDSHIP_ID,
      requesterId: USER_B,
      addresseeId: USER_A,
      status: 'PENDING',
    });

    const dupRes = await request(app)
      .post('/api/friends/request')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ addresseeId: USER_B });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('REQUEST_ALREADY_EXISTS');
  });

  it('allows only addressee to accept pending friend request (403 requester, 200 addressee)', async () => {
    mockFriendRepo.findById.mockResolvedValue({
      id: FRIENDSHIP_ID,
      requesterId: USER_A,
      addresseeId: USER_B,
      status: 'PENDING',
    });

    const requesterRes = await request(app)
      .patch(`/api/friends/${FRIENDSHIP_ID}/accept`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(requesterRes.status).toBe(403);
    expect(requesterRes.body.code).toBe('NOT_ADDRESSEE');

    mockFriendRepo.acceptRequest.mockResolvedValue({
      id: FRIENDSHIP_ID,
      requesterId: USER_A,
      addresseeId: USER_B,
      status: 'ACCEPTED',
    });

    const addresseeRes = await request(app)
      .patch(`/api/friends/${FRIENDSHIP_ID}/accept`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(addresseeRes.status).toBe(200);
    expect(addresseeRes.body.success).toBe(true);
  });

  it('GET /api/friends never leaks Private room (BR-06) and exposes Public active room', async () => {
    mockFriendRepo.listByUser.mockResolvedValue([
      {
        id: FRIENDSHIP_ID,
        requesterId: USER_A,
        addresseeId: USER_B,
        status: 'ACCEPTED',
        updatedAt: new Date(),
        requester: {
          id: USER_A,
          username: 'user_a',
          avatarUrl: null,
          statusNote: null,
          statusExpiresAt: null,
          roomParticipations: [],
        },
        addressee: {
          id: USER_B,
          username: 'friend_in_private',
          avatarUrl: null,
          statusNote: 'Chill night',
          statusExpiresAt: new Date(Date.now() + 3600_000),
          roomParticipations: [
            {
              room: {
                roomCode: 'SECRET01',
                title: 'Secret Room',
                genreTag: 'Lo-fi',
                isPrivate: true,
                status: 'ACTIVE',
              },
            },
          ],
        },
      },
      {
        id: '55555555-5555-4555-8555-555555555555',
        requesterId: USER_A,
        addresseeId: '66666666-6666-4666-8666-666666666666',
        status: 'ACCEPTED',
        updatedAt: new Date(),
        requester: {
          id: USER_A,
          username: 'user_a',
          avatarUrl: null,
          statusNote: null,
          statusExpiresAt: null,
          roomParticipations: [],
        },
        addressee: {
          id: '66666666-6666-4666-8666-666666666666',
          username: 'friend_in_public',
          avatarUrl: null,
          statusNote: null,
          statusExpiresAt: null,
          roomParticipations: [
            {
              room: {
                roomCode: 'PUBLIC01',
                title: 'Public Lofi Room',
                genreTag: 'Lo-fi',
                isPrivate: false,
                status: 'ACTIVE',
              },
            },
          ],
        },
      },
    ]);

    const res = await request(app)
      .get('/api/friends')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.data.friends).toHaveLength(2);
    expect(res.body.data.friends[0].currentRoom).toBeNull();
    expect(res.body.data.friends[1].currentRoom).toEqual({
      roomCode: 'PUBLIC01',
      title: 'Public Lofi Room',
      genreTag: 'Lo-fi',
    });
  });
});

describe('Preset Tracks API (/api/presets)', () => {
  it('returns active preset tracks', async () => {
    mockPresetRepo.listActive.mockResolvedValue([
      {
        id: TRACK_ID,
        title: 'Lofi Hip Hop Radio',
        genreTag: 'Lo-fi',
        sourceType: 'YOUTUBE',
        trackUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
        thumbnailUrl: null,
        isActive: true,
      },
    ]);

    const res = await request(app).get('/api/presets?genre=Lo-fi');
    expect(res.status).toBe(200);
    expect(res.body.data.presets).toHaveLength(1);
    expect(mockPresetRepo.listActive).toHaveBeenCalledWith('Lo-fi');
  });
});
