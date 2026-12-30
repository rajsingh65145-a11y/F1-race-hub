import { createServer, type Server } from 'node:http';
import { createApp } from './app.js';
import { disconnectMongo } from './config/mongo.js';
import { disconnectDatabase } from './config/prisma.js';

export function createAppServer(): Server {
  const app = createApp();
  return createServer(app);
}

export function startServer(
  port: number = Number(process.env.PORT) || 4000
): Promise<Server> {
  const server = createAppServer();
  let shuttingDown = false;

  const shutdown = (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`Received ${signal}. Shutting down Express server gracefully...`);

    const forceTimer = setTimeout(() => {
      console.error('Graceful shutdown timed out. Forcing exit.');
      server.closeAllConnections?.();
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.closeIdleConnections?.();
    server.close(async () => {
      try {
        const results = await Promise.allSettled([
          disconnectDatabase(),
          disconnectMongo(),
        ]);

        if (results[0].status === 'rejected') {
          console.error('Error disconnecting PostgreSQL:', results[0].reason);
        } else {
          console.log('PostgreSQL connection closed.');
        }

        if (results[1].status === 'rejected') {
          console.error('Error disconnecting MongoDB:', results[1].reason);
        } else {
          console.log('MongoDB connection closed.');
        }

        clearTimeout(forceTimer);
        console.log('Express server closed.');
        process.exit(0);
      } catch (err) {
        console.error('Unexpected error during graceful shutdown:', err);
        clearTimeout(forceTimer);
        process.exit(1);
      }
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.removeListener('error', reject);
      console.log(
        `F1 Hub Backend Express server listening on http://localhost:${port}`
      );
      resolve(server);
    });
  });
}
