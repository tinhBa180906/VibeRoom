import bcrypt from 'bcryptjs';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Set required test env vars before importing app
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.DIRECT_URL = 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = 'test-jwt-secret-key-minimum-32-chars-long';
process.env.JWT_EXPIRES_IN = '1h';
process.env.BCRYPT_SALT_ROUNDS = '10';
process.env.CLIENT_URL = 'http://localhost:5173';

const mockUserRepo = {
  findByEmail: vi.fn(),
  findByUsername: vi.fn(),
  findByEmailOrUsername: vi.fn(),
  findById: vi.fn(),
  findAuthStatusById: vi.fn(),
  createUser: vi.fn(),
  updateUserStatusNote: vi.fn(),
  updateAvatar: vi.fn(),
};

vi.mock('../../src/repositories/user.repository', () => ({
  userRepository: mockUserRepo,
  UserRepository: vi.fn(() => mockUserRepo),
}));

vi.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    $disconnect: vi.fn(),
  },
}));

let app: typeof import('../../src/app').default;

beforeAll(async () => {
  const mod = await import('../../src/app');
  app = mod.default;
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/health', () => {
  it('returns 200 and database connected status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      status: 'ok',
      database: 'connected',
    });
  });
});

describe('POST /api/auth/register', () => {
  it('registers a new user and returns JWT + sanitized user', async () => {
    mockUserRepo.findByEmail.mockResolvedValue(null);
    mockUserRepo.findByUsername.mockResolvedValue(null);
    mockUserRepo.createUser.mockResolvedValue({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'minh@example.com',
      username: 'minh_chill',
      avatarUrl: null,
      role: 'USER',
      accountStatus: 'ACTIVE',
      favoriteGenres: [],
      statusNote: null,
      statusExpiresAt: null,
      createdAt: new Date().toISOString(),
    });

    const res = await request(app).post('/api/auth/register').send({
      email: 'minh@example.com',
      username: 'minh_chill',
      password: 'Password123',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTypeOf('string');
    expect(res.body.data.user.email).toBe('minh@example.com');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.headers['set-cookie']?.[0]).toContain('viberoom_token=');
  });

  it('rejects weak password with 400 VALIDATION_ERROR', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: 'minh@example.com',
      username: 'minh_chill',
      password: 'weak',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('rejects duplicate email with 409 EMAIL_ALREADY_EXISTS', async () => {
    mockUserRepo.findByEmail.mockResolvedValue({
      id: 'existing-id',
      email: 'minh@example.com',
    });

    const res = await request(app).post('/api/auth/register').send({
      email: 'minh@example.com',
      username: 'minh_chill',
      password: 'Password123',
    });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('EMAIL_ALREADY_EXISTS');
  });
});

describe('POST /api/auth/login', () => {
  it('logs in active user with valid password', async () => {
    const passwordHash = await bcrypt.hash('Password123', 10);
    mockUserRepo.findByEmailOrUsername.mockResolvedValue({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'minh@example.com',
      username: 'minh_chill',
      passwordHash,
      avatarUrl: null,
      role: 'USER',
      accountStatus: 'ACTIVE',
      favoriteGenres: [],
      statusNote: null,
      statusExpiresAt: null,
      createdAt: new Date(),
    });

    const res = await request(app).post('/api/auth/login').send({
      login: 'minh@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTypeOf('string');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('returns 401 INVALID_CREDENTIALS when password is wrong', async () => {
    const passwordHash = await bcrypt.hash('Password123', 10);
    mockUserRepo.findByEmailOrUsername.mockResolvedValue({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'minh@example.com',
      username: 'minh_chill',
      passwordHash,
      role: 'USER',
      accountStatus: 'ACTIVE',
    });

    const res = await request(app).post('/api/auth/login').send({
      login: 'minh@example.com',
      password: 'WrongPassword123',
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('returns 403 ACCOUNT_BANNED when account is banned', async () => {
    const passwordHash = await bcrypt.hash('Password123', 10);
    mockUserRepo.findByEmailOrUsername.mockResolvedValue({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'minh@example.com',
      username: 'minh_chill',
      passwordHash,
      role: 'USER',
      accountStatus: 'BANNED',
    });

    const res = await request(app).post('/api/auth/login').send({
      login: 'minh@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('ACCOUNT_BANNED');
  });
});

describe('GET /api/auth/me', () => {
  it('returns 200 with user profile when Bearer token is valid', async () => {
    const { signAccessToken } = await import('../../src/utils/jwt');
    const token = signAccessToken('11111111-1111-1111-1111-111111111111', 'USER');

    mockUserRepo.findAuthStatusById.mockResolvedValue({
      id: '11111111-1111-1111-1111-111111111111',
      role: 'USER',
      accountStatus: 'ACTIVE',
    });
    mockUserRepo.findById.mockResolvedValue({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'minh@example.com',
      username: 'minh_chill',
      avatarUrl: null,
      role: 'USER',
      accountStatus: 'ACTIVE',
      favoriteGenres: [],
      statusNote: null,
      statusExpiresAt: null,
      createdAt: new Date().toISOString(),
    });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.username).toBe('minh_chill');
  });

  it('returns 401 AUTH_TOKEN_MISSING when no token is provided', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('AUTH_TOKEN_MISSING');
  });

  it('returns 401 AUTH_TOKEN_INVALID when token is malformed or tampered', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('AUTH_TOKEN_INVALID');
  });
});

describe('POST /api/auth/logout', () => {
  it('clears auth cookie and returns 200', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
