import { config } from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { writeFile } from 'node:fs/promises';
import { interactionRequest } from '../src/reviewer.js';
config({ path: '../../packages/mcp-audit/.env', quiet: true }); config({ quiet: true, override: true });
if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL || !process.env.PUBLIC_MCP_URL || !process.env.MCP_REVIEW_TOKEN) {
  console.error('BLOCKED: GEMINI credentials, PUBLIC_MCP_URL and MCP_REVIEW_TOKEN are required.'); process.exitCode = 1;
} else {
  try {
    const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const body = interactionRequest(process.env.GEMINI_MODEL, process.env.PUBLIC_MCP_URL);
    const authenticatedBody = { ...body, tools: body.tools.map(t => ({ ...t, headers: { ...t.headers, Authorization: `Bearer ${process.env.MCP_REVIEW_TOKEN}` } })) };
    const result = await client.interactions.create(authenticatedBody, { timeout: 60000, maxRetries: 0 });
    // Review is a draft until the report is validated and a human approves publishing.
    await writeFile('interaction-draft.json', JSON.stringify({ recordedAt: new Date().toISOString(), scope: 'live Gemini Interactions HTTP MCP', result }, null, 2));
    console.error('Live response saved locally as interaction-draft.json; inspect before publication.');
  } catch { console.error('BLOCKED: Live Gemini Interactions request failed. No mock fallback; raw SDK error withheld.'); process.exitCode = 1; }
}
