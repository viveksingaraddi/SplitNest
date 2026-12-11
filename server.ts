import 'dotenv/config';
import path from 'path';
import express from 'express';
import { createApp } from './server/app.ts';
import { loadDb } from './server/storage.ts';

async function startServer() {
  const app = createApp();
  await loadDb();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SplitNest server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
