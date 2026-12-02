import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { isOriginAllowed } from './config/env';
import { prisma } from './config/prisma';
import { errorHandler, notFoundHandler } from './middlewares/error.middleware';
import { apiLimiter } from './middlewares/rateLimit.middleware';
import adminRoutes from './routes/admin.routes';
import authRoutes from './routes/auth.routes';
import friendRoutes from './routes/friend.routes';
import lyricsRoutes from './routes/lyrics.routes';
import presetRoutes from './routes/preset.routes';
import reportRoutes from './routes/report.routes';
import roomRoutes from './routes/room.routes';
import savedTrackRoutes from './routes/savedTrack.routes';
import trackSearchRoutes from './routes/trackSearch.routes';
import userRoutes from './routes/user.routes';

const app = express();

// Trust first proxy when deployed behind reverse proxy (Render/Railway/Nginx)
app.set('trust proxy', 1);

// Security headers & CORS
app.use(
  helmet({
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  }),
);
app.use(
  cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        console.warn('[CORS] Blocked origin:', origin);
        callback(null, false);
      }
    },
    credentials: true,
  }),
);

// Body & Cookie parsing (strict 10kb JSON limit to prevent payload abuse)
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());

// General API rate limit
app.use('/api', apiLimiter);

// Health check (verifies PostgreSQL/Supabase connectivity via Prisma)
app.get('/api/health', async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'viberoom-server',
    database: 'connected',
  });
});

// Feature Routes
app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/saved-tracks', savedTrackRoutes);
app.use('/api/friends', friendRoutes);
app.use('/api/users', userRoutes);
app.use('/api/presets', presetRoutes);
app.use('/api/tracks', trackSearchRoutes);
app.use('/api/lyrics', lyricsRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/admin', adminRoutes);

// 404 & Global Error Handler
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
