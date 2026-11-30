import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.DIRECT_URL = 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = 'test-jwt-secret-key-minimum-32-chars-long';
process.env.JWT_EXPIRES_IN = '1h';
process.env.CLIENT_URL = 'http://localhost:5173';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const TARGET_USER_ID = '44444444-4444-4444-8444-444444444444';
const ROOM_ID = '55555555-5555-4555-8555-555555555555';
const REPORT_ID = '66666666-6666-4666-8666-666666666666';
const PRESET_ID = '77777777-7777-4777-8777-777777777777';

const mockUserRepo = {
  findAuthStatusById: vi.fn(),
  findById: vi.fn(),
};

const mockRoomRepo = {
  findById: vi.fn(),
  closeRoom: vi.fn(),
};

const mockReportRepo = {
  findPendingDuplicate: vi.fn(),
  create: vi.fn(),
  findById: vi.fn(),
  list: vi.fn(),
  resolve: vi.fn(),
};

const mockAdminRepo = {
  getStats: vi.fn(),
  listUsers: vi.fn(),
  updateUserAccountStatus: vi.fn(),
};

const mockPresetRepo = {
  listActive: vi.fn(),
  listAll: vi.fn(),
  findById: vi.fn(),
  create: vi.fn(),
  updateById: vi.fn(),
  deleteById: vi.fn(),
};

vi.mock('../../src/repositories/user.repository', () => ({
  userRepository: mockUserRepo,
  UserRepository: vi.fn(() => mockUserRepo),
}));

vi.mock('../../src/repositories/room.repository', () => ({
  roomRepository: mockRoomRepo,
  RoomRepository: vi.fn(() => mockRoomRepo),
}));

vi.mock('../../src/repositories/report.repository', () => ({
  reportRepository: mockReportRepo,
  ReportRepository: vi.fn(() => mockReportRepo),
}));

vi.mock('../../src/repositories/admin.repository', () => ({
  adminRepository: mockAdminRepo,
  AdminRepository: vi.fn(() => mockAdminRepo),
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
let adminToken: string;
let userToken: string;

beforeAll(async () => {
  const [{ default: loadedApp }, { signAccessToken }] = await Promise.all([
    import('../../src/app'),
    import('../../src/utils/jwt'),
  ]);
  app = loadedApp;
  adminToken = signAccessToken(ADMIN_ID, 'ADMIN');
  userToken = signAccessToken(USER_ID, 'USER');
});

beforeEach(() => {
  vi.clearAllMocks();
  mockUserRepo.findAuthStatusById.mockImplementation(async (id: string) => {
    if (id === ADMIN_ID || id === OTHER_ADMIN_ID) {
      return { id, role: 'ADMIN', accountStatus: 'ACTIVE' };
    }
    if (id === USER_ID || id === TARGET_USER_ID) {
      return { id, role: 'USER', accountStatus: 'ACTIVE' };
    }
    return null;
  });
});

describe('Reports API (POST /api/reports)', () => {
  it('creates a report, strips XSS tags, blocks self-report and duplicate PENDING reports', async () => {
    // Self-report blocked
    const selfRes = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        targetType: 'USER',
        targetId: USER_ID,
        reason: 'Trying to report myself for testing',
      });
    expect(selfRes.status).toBe(400);
    expect(selfRes.body.code).toBe('SELF_REPORT');

    // Valid report with XSS stripped
    mockReportRepo.findPendingDuplicate.mockResolvedValueOnce(null);
    mockReportRepo.create.mockImplementationOnce(async (data) => ({
      id: REPORT_ID,
      ...data,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    }));

    const okRes = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        targetType: 'USER',
        targetId: TARGET_USER_ID,
        reason: '<script>alert(1)</script>Spamming links in room chat repeatedly',
      });
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.report.reason).toBe('Spamming links in room chat repeatedly');

    // Duplicate pending report blocked
    mockReportRepo.findPendingDuplicate.mockResolvedValueOnce({ id: REPORT_ID });
    const dupRes = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        targetType: 'USER',
        targetId: TARGET_USER_ID,
        reason: 'Reporting the exact same user again',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('ALREADY_REPORTED');
  });
});

describe('Admin Authorization Guard (/api/admin/*)', () => {
  it('forbids regular USER from accessing /api/admin/stats (403 INSUFFICIENT_ROLE)', async () => {
    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('INSUFFICIENT_ROLE');
  });

  it('allows ADMIN to fetch stats (200)', async () => {
    mockAdminRepo.getStats.mockResolvedValue({
      totalUsers: 42,
      activeRooms: 5,
      pendingReports: 2,
      activePresets: 10,
    });

    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.totalUsers).toBe(42);
  });
});

describe('Admin Moderation (Reports, Users, Rooms)', () => {
  it('resolves a USER report with action=BAN_USER', async () => {
    mockReportRepo.findById.mockResolvedValue({
      id: REPORT_ID,
      targetType: 'USER',
      targetId: TARGET_USER_ID,
      status: 'PENDING',
    });
    mockAdminRepo.updateUserAccountStatus.mockResolvedValue({
      id: TARGET_USER_ID,
      accountStatus: 'BANNED',
    });
    mockReportRepo.resolve.mockResolvedValue({
      id: REPORT_ID,
      status: 'RESOLVED',
      resolvedBy: ADMIN_ID,
    });

    const res = await request(app)
      .patch(`/api/admin/reports/${REPORT_ID}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'RESOLVED', action: 'BAN_USER' });

    expect(res.status).toBe(200);
    expect(mockAdminRepo.updateUserAccountStatus).toHaveBeenCalledWith(TARGET_USER_ID, 'BANNED');
    expect(mockReportRepo.resolve).toHaveBeenCalledWith(REPORT_ID, ADMIN_ID, 'RESOLVED');
  });

  it('resolves a ROOM report with action=CLOSE_ROOM', async () => {
    mockReportRepo.findById.mockResolvedValue({
      id: REPORT_ID,
      targetType: 'ROOM',
      targetId: ROOM_ID,
      status: 'PENDING',
    });
    mockRoomRepo.findById.mockResolvedValue({ id: ROOM_ID, status: 'ACTIVE' });
    mockRoomRepo.closeRoom.mockResolvedValue(undefined);
    mockReportRepo.resolve.mockResolvedValue({
      id: REPORT_ID,
      status: 'RESOLVED',
      resolvedBy: ADMIN_ID,
    });

    const res = await request(app)
      .patch(`/api/admin/reports/${REPORT_ID}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'RESOLVED', action: 'CLOSE_ROOM' });

    expect(res.status).toBe(200);
    expect(mockRoomRepo.closeRoom).toHaveBeenCalledWith(ROOM_ID);
  });

  it('blocks admin from banning self or banning another ADMIN (403)', async () => {
    const selfBan = await request(app)
      .patch(`/api/admin/users/${ADMIN_ID}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ accountStatus: 'BANNED' });
    expect(selfBan.status).toBe(403);
    expect(selfBan.body.code).toBe('CANNOT_BAN_SELF');

    const otherAdminBan = await request(app)
      .patch(`/api/admin/users/${OTHER_ADMIN_ID}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ accountStatus: 'BANNED' });
    expect(otherAdminBan.status).toBe(403);
    expect(otherAdminBan.body.code).toBe('CANNOT_BAN_ADMIN');
  });
});

describe('Admin Preset Tracks CRUD (/api/admin/presets)', () => {
  it('creates, toggles isActive, and deletes a preset track', async () => {
    mockPresetRepo.create.mockResolvedValue({
      id: PRESET_ID,
      title: 'Midnight Study Beats',
      genreTag: 'Lo-fi',
      sourceType: 'YOUTUBE',
      trackUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
      isActive: true,
    });

    const createRes = await request(app)
      .post('/api/admin/presets')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Midnight Study Beats',
        genreTag: 'Lo-fi',
        sourceType: 'YOUTUBE',
        trackUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
      });
    expect(createRes.status).toBe(201);

    mockPresetRepo.findById.mockResolvedValue({ id: PRESET_ID, isActive: true });
    mockPresetRepo.updateById.mockResolvedValue({ id: PRESET_ID, isActive: false });

    const toggleRes = await request(app)
      .patch(`/api/admin/presets/${PRESET_ID}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(toggleRes.status).toBe(200);
    expect(toggleRes.body.data.preset.isActive).toBe(false);

    mockPresetRepo.deleteById.mockResolvedValue(true);
    const delRes = await request(app)
      .delete(`/api/admin/presets/${PRESET_ID}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
  });
});
