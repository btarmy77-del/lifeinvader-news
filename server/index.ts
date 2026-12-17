import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { envConfig, ROOT_DIR, UPLOADS_DIR } from './config.js';
import { db } from './db/index.js';
import { authRouter } from './routes/auth.js';
import { mediaRouter } from './routes/media.js';
import { articlesRouter } from './routes/articles.js';
import { settingsRouter } from './routes/settings.js';
import { humanizerRouter } from './routes/humanizer.js';

async function bootstrap(): Promise<void> {
  await db.init();

  const app = express();
  app.set('trust proxy', 1);
  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '10mb' }));

  // Serve optimized uploaded screenshots & thumbnails
  app.use('/uploads', express.static(UPLOADS_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'LifeInvader News Management System',
      database: db.backend,
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/media', mediaRouter);
  app.use('/api/articles', articlesRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/humanizer', humanizerRouter);

  // Serve production Vite build when dist/ exists
  const distDir = path.join(ROOT_DIR, 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(envConfig.port, () => {
    console.log(
      `[LifeInvader News API] listening on http://localhost:${envConfig.port} (db: ${db.backend})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
