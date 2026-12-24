import { chromium } from '@playwright/test';
import { writeFile, mkdir } from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const url = process.env.PREVIEW_URL ?? 'http://127.0.0.1:5186';
const out = process.env.EVIDENCE_DIR ?? 'preview-evidence';
await mkdir(out, { recursive: true }); const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => { window.__lab6Timings = []; new PerformanceObserver(list => { for (const e of list.getEntries()) window.__lab6Timings.push({ name:e.name, duration:e.duration, interactionId:e.interactionId, startTime:e.startTime }); }).observe({type:'event',durationThreshold:16,buffered:true}); });
  const page = await context.newPage(); const cdp = await context.newCDPSession(page);
  await cdp.send('Tracing.start', { categories: 'devtools.timeline,blink.user_timing,loading', transferMode: 'ReturnAsStream' });
  await page.goto(url); await page.getByRole('button', { name: 'Run token burst' }).click();
  await page.getByText('1 rendered batches').waitFor();
  await writeFile(`${out}/accessibility.txt`, await page.locator('body').ariaSnapshot());
  await page.screenshot({ path: `${out}/preview.png`, fullPage: true });
  const checks = await page.evaluate(() => ({ recordedAt: new Date().toISOString(), url: location.origin, eventTimings: window.__lab6Timings,
    targets: [...document.querySelectorAll('button,input,textarea')].map(e => {const r=e.getBoundingClientRect();return {label:e.getAttribute('aria-label')??e.textContent?.trim()??e.id, width:r.width,height:r.height};}) }));
  const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve)); await cdp.send('Tracing.end'); const { stream } = await done;
  let trace = ''; for (;;) { const chunk = await cdp.send('IO.read', { handle: stream }); trace += chunk.data; if (chunk.eof) break; } await cdp.send('IO.close', {handle:stream});
  await writeFile(`${out}/devtools-trace.json`, trace); await writeFile(`${out}/browser-checks.json`, JSON.stringify(checks,null,2));
  const findings = checks.targets.filter(t=>t.width<44||t.height<44).map(t=>({area:'touch target',severity:'error',finding:`${t.label}: ${t.width} x ${t.height}`}));
  await writeFile(`${out}/preview-report.json`, JSON.stringify({commitSha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),runId:process.env.GITHUB_RUN_ID??'0',recordedAt:new Date().toISOString(),findings},null,2));
} finally { await browser.close(); }
/* global process, window, PerformanceObserver, location, document */
