import { config } from 'dotenv';
import { reviewServer } from '../src/mcp.js';
config({ quiet: true });
const origins = (process.env.MCP_ORIGINS ?? '').split(',').filter(Boolean);
if (!origins.length || !process.env.MCP_REVIEW_TOKEN) throw Error('MCP_ORIGINS and MCP_REVIEW_TOKEN required');
reviewServer({ origins, reportPath: process.env.MCP_REPORT ?? 'preview-report.json', token: process.env.MCP_REVIEW_TOKEN,writeToken:process.env.MCP_REPORT_WRITE_TOKEN }).listen(Number(process.env.PORT ?? 3187), process.env.HOST ?? '127.0.0.1', () => console.error('Read-only reviewer started'));
