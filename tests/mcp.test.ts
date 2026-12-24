import { it, expect } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { reviewServer } from '../src/mcp.js';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
it('real stateless HTTP transport: Origin/protocol/method guard and read-only tool discovery', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lab6-mcp-review-')); const report = join(root,'report.json');
  const content={commitSha:'a'.repeat(40),runId:'1',recordedAt:new Date().toISOString(),findings:[]};await writeFile(report,JSON.stringify(content));
  const server = reviewServer({ origins: ['https://review.example'], reportPath: report });
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
  const headers = { 'Content-Type':'application/json', Accept:'application/json, text/event-stream', Origin:'https://review.example', 'MCP-Protocol-Version':'2026-07-28', 'Mcp-Method':'tools/list' };
  try {
    expect((await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status).toBe(403);
    expect((await fetch(url,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})})).status).toBe(400); // missing modern per-request envelope
    const client = new Client({name:'bonus-live-transport-test',version:'1.0.0'}, {versionNegotiation:{mode:{pin:'2026-07-28'}}});
    try {
      await client.connect(new StreamableHTTPClientTransport(new URL(url), {requestInit:{headers:{Origin:'https://review.example'}}}));
      const tools = await client.listTools(); expect(tools.tools.map(t=>t.name)).toEqual(['read_preview_report']);
      expect(tools.tools[0].annotations?.readOnlyHint).toBe(true);
      const result = await client.callTool({name:'read_preview_report',arguments:{}}); expect(result.structuredContent).toEqual(content);
    } finally { await client.close(); }
  } finally { await new Promise<void>(r=>{server.close(()=>r());server.closeAllConnections();});await rm(root,{recursive:true,force:true}); }
});
