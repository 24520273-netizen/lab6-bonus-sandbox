import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createBonusApp } from '../src/app.js';
import { mergeCards, batchTokens } from '../src/client.js';
import { sniffImage } from '../src/security.js';
import { validateMcpRequest, reviewMarkdown, interactionRequest } from '../src/reviewer.js';

describe('Bonus contracts (mock ports, no live cloud claim)', () => {
  it('merges optimistic + realtime + response into exactly one card', () => {
    const a = { _id: 'pending', clientRequestId: 'r', caption: 'a', pending: true };
    expect(mergeCards([a], [{ ...a, _id: 'mongo', pending: false }])).toEqual([{ ...a, _id: 'mongo', pending: false }]);
  });
  it('batches token updates to one frame and cancels on dispose', () => {
    const jobs = new Map<number, FrameRequestCallback>(); let id = 0; const output: string[] = [];
    const batch = batchTokens(t => output.push(t), cb => { jobs.set(++id, cb); return id; }, n => { jobs.delete(n); });
    for (let i = 0; i < 100; i++) batch.push('x');
    expect(jobs.size).toBe(1); jobs.get(1)!(0); jobs.delete(1);
    expect(output).toEqual(['x'.repeat(100)]); batch.push('y'); batch.dispose(); expect(jobs.size).toBe(0);
  });
  it('rejects MIME-spoofed executables and truncated PNG', () => {
    expect(sniffImage(Buffer.from('MZ executable'), 'image/png')).toBe(false);
    expect(sniffImage(Buffer.from([137,80,78,71]), 'image/png')).toBe(false);
    expect(sniffImage(Buffer.from([137,80,78,71,13,10,26,10]), 'image/png')).toBe(true);
  });
  it('checks Origin, protocol and method before MCP dispatch', () => {
    const headers = { origin: 'https://review.example', version: '2026-07-28', method: 'tools/list' };
    expect(validateMcpRequest(headers, { method: 'tools/list' }, ['https://review.example'])).toBe(200);
    expect(validateMcpRequest({ ...headers, origin: undefined }, {}, ['https://review.example'])).toBe(403);
    expect(validateMcpRequest({ ...headers, version: 'bad' }, {}, ['https://review.example'])).toBe(400);
    expect(validateMcpRequest(headers, { method: 'tools/call' }, ['https://review.example'])).toBe(400);
  });
  it('binds native Gemini Interactions HTTP MCP and escapes review output', () => {
    const body = interactionRequest('model', 'https://review.example/mcp');
    expect(body.tools[0].type).toBe('mcp_server');
    expect(body.tools[0]).toHaveProperty('url');
    expect(reviewMarkdown([{ area: 'a|b', finding: '<script>', severity: 'warning' }])).not.toContain('<script>');
  });
  it('enforces auth and HTTP hardening, returns cached HTTP 200 on replay', async () => {
    const saved = new Map();
    const app = createBonusApp({ verify: async t => { if (t !== 'synthetic') throw Error(); return 'u'; },
      save: async input => { const old = saved.get(input.clientRequestId); if (old) return { post: old, replay: true }; const post = { ...input, _id: '1' }; saved.set(input.clientRequestId, post); return { post, replay: false }; },
      list: async () => [...saved.values()], origins: ['http://127.0.0.1:5186'] });
    expect((await request(app).post('/api/posts').send({})).status).toBe(401);
    const data = { clientRequestId: '37b2c5a2-a0b4-43d2-86f7-df4c854164f9', caption: 'test' };
    expect((await request(app).post('/api/posts').set('Authorization', 'Bearer synthetic').send(data)).status).toBe(201);
    const replay = await request(app).post('/api/posts').set('Authorization', 'Bearer synthetic').send(data);
    expect(replay.status).toBe(200); expect(saved.size).toBe(1);
    expect(replay.headers['content-security-policy']).toContain("default-src 'self'");
    expect(replay.headers['strict-transport-security']).toContain('preload');
    expect((await request(app).get('/api/posts').set('Origin', 'https://evil.example')).status).toBe(403);
    expect((await request(app).post('/api/avatar').set('Authorization', 'Bearer synthetic').set('Content-Type','image/png').send(Buffer.from('MZ fake'))).status).toBe(422);
  });
});
