import type { IncomingMessage, ServerResponse } from 'http';
import { createApp } from '../server/app.ts';

const app = createApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const rewrittenPath = parsed.searchParams.get('__vercel_path');
      if (rewrittenPath !== null) {
        parsed.searchParams.delete('__vercel_path');
        const cleanSegment = rewrittenPath.replace(/^\/+/, '');
        const qs = parsed.searchParams.toString();
        req.url = `/api${cleanSegment ? `/${cleanSegment}` : ''}${qs ? `?${qs}` : ''}`;
      }
    } catch {
      // keep original req.url if URL parsing fails
    }
  }

  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
