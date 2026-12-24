import express from 'express';
import type { ErrorRequestHandler, Request } from 'express';
import { z } from 'zod';
import { hardening, sniffImage } from './security.js';

export const intentSchema = z.object({ clientRequestId: z.uuid(), caption: z.string().trim().min(1).max(500) }).strict();
export type PostInput = z.infer<typeof intentSchema> & { authorUid: string };
export type Post = PostInput & { _id: string; createdAt?: string };
export class Conflict extends Error {}
export interface Ports {
  verify: (token: string) => Promise<string>;
  save: (input: PostInput) => Promise<{ post: Post; replay: boolean }>;
  list: () => Promise<Post[]>;
  moderate?: (uid: string, target: string, action: 'flag' | 'verify') => Promise<unknown>;
  origins: string[];
}
export function createBonusApp(ports: Ports) {
  const app = express(); app.disable('x-powered-by'); app.use(hardening(ports.origins));
  async function owner(req: Request) {
    const token = req.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
    try { if (!token) throw Error(); const uid = await ports.verify(token); if (!uid) throw Error(); return uid; }
    catch { throw Object.assign(Error('Authentication required'), { status: 401 }); }
  }
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', scope: 'isolated Bonus workspace' }));
  app.get('/api/posts', async (_req, res) => res.json(await ports.list()));
  app.post('/api/posts', express.json({ limit: '4kb' }), async (req, res) => {
    const authorUid = await owner(req); const input = intentSchema.parse(req.body);
    const result = await ports.save({ ...input, authorUid });
    res.status(result.replay ? 200 : 201).json(result.post);
  });
  app.post('/api/posts/:id/moderate', express.json({ limit:'4kb' }), async (req,res) => {
    const uid=await owner(req); const {action}=z.object({action:z.enum(['flag','verify'])}).strict().parse(req.body);
    if (!ports.moderate) { res.status(503).json({error:'PostgreSQL bridge unavailable'});return; }
    res.status(201).json(await ports.moderate(uid,req.params.id,action));
  });
  // Small avatar validation only. Social media uploads continue to use direct cloud storage.
  app.post('/api/avatar', express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
    await owner(req);
    if (!Buffer.isBuffer(req.body) || !sniffImage(req.body, req.get('Content-Type') ?? '')) {
      res.status(422).json({ error: 'Invalid image signature' }); return;
    }
    res.json({ valid: true, bytes: req.body.length });
  });
  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    void _next;
    const status = error instanceof Conflict ? 409 : error instanceof z.ZodError ? 400 :
      typeof error === 'object' && error !== null && 'status' in error ? Number(error.status) : 500;
    res.status([400,401,409,413].includes(status) ? status : 500).json({ error: status === 409 ? 'Request ID already used for a different intent' : status === 401 ? 'Authentication required' : 'Request rejected' });
  };
  app.use(errors); return app;
}
