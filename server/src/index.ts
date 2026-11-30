import http from 'http';
import app from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { createSocketServer, stateStore } from './sockets';

const httpServer = http.createServer(app);
const io = createSocketServer(httpServer);

httpServer.listen(env.PORT, () => {
  console.log(`VibeRoom HTTP + Socket.IO server listening on port ${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, shutting down gracefully...`);
  io.close(() => {
    httpServer.close(async () => {
      await stateStore.disconnect();
      await prisma.$disconnect();
      process.exit(0);
    });
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
