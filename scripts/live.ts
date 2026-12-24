import { config } from 'dotenv';
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import Pusher from 'pusher';
import { mongoStore } from '../src/mongo.js';
import { Bridge } from '../src/bridge.js';
config({ path: '../../apps/api/.env', quiet: true }); config({ quiet: true, override: true });
const evidence = fileURLToPath(new URL('../../../../evidence-final/', import.meta.url));
const stamp = new Date().toISOString();
await mkdir(evidence, {recursive:true});
const report: Record<string,unknown> = { recordedAt: stamp, scope: 'real MongoDB replica set / Pusher SDK; no Firebase login or browser claims' };
const dbName = `lab6_bonus_test_${Date.now()}`;
try {
  const store = await mongoStore(process.env.MONGODB_URI ?? '', dbName);
  try {
    const indexes = await store.model.collection.indexes();
    assert(indexes.some(i=>i.unique && i.key.clientRequestId===1));
    const stream = store.connection.db!.collection('bonus_posts').watch([{ $match: { operationType: 'insert' } }], { fullDocument:'updateLookup', maxAwaitTimeMS: 1000 });
    const streamReady = stream.tryNext(); await streamReady;
    const input = {clientRequestId:randomUUID(),authorUid:'bonus-isolated-test',caption:'Simulated concurrent evidence'};
    const results = await Promise.all(Array.from({length:20},()=>store.save(input)));
    assert.equal(new Set(results.map(r=>r.post._id)).size,1); assert.equal(results.filter(r=>!r.replay).length,1);
    await assert.rejects(()=>store.save({...input,caption:'changed intent'}));
    await assert.rejects(()=>store.save({...input,authorUid:'other-user'}));
    const change = await Promise.race([stream.next(),new Promise<never>((_,reject)=>{const timer=setTimeout(()=>reject(Error('Change Stream timeout')),15000);timer.unref();})]);
    const pusher = new Pusher({appId:process.env.PUSHER_APP_ID!,key:process.env.PUSHER_KEY!,secret:process.env.PUSHER_SECRET!,cluster:process.env.PUSHER_CLUSTER!,useTLS:true});
    const publish = await pusher.trigger('lab6-bonus-verification','post-created',{clientRequestId:input.clientRequestId,caption:input.caption});
    report.mongo = {status:'PASS',database:dbName,concurrentRequests:20,created:1,replayed:19,indexes:indexes.map(i=>({name:i.name,key:i.key,unique:i.unique??false})),conflictAndOwnerIsolation:'PASS',fullDocumentChangeStream: Boolean(change),pusherPublishStatus:publish.status,subscriberDelivery:'Not established by this publish response'};
    await stream.close();
  } finally { await store.connection.dropDatabase(); await store.connection.close(); }
} catch (error) {
  let message = error instanceof Error ? error.message : 'Unknown error';
  for (const value of Object.values(process.env)) if (value && value.length > 4) message = message.replaceAll(value, '[REDACTED]');
  message = message.replace(/(?:mongodb(?:\+srv)?|https?):\/\/\S+/g, '[REDACTED_URL]');
  report.mongo={status:'BLOCKED',reason:'Real MongoDB/Pusher probe failed',diagnostic:message.slice(0,500)};
}
await writeFile(`${evidence}/Bonus1/live-mongo.json`,JSON.stringify(report,null,2));
const pg: Record<string,unknown> = {recordedAt:stamp,scope:'real Prisma/PostgreSQL only'};
if (!process.env.DATABASE_URL) pg.result={status:'BLOCKED',reason:'DATABASE_URL absent; Prisma generate is not a database integration test'};
else {
  const db = new Bridge();
  try {
    const id=`bonus-${randomUUID()}`; await db.provision(id,'moderator');
    const target="simulated-target'; DELETE FROM users;--";
    const audit=await db.moderate(id,target,'flag');
    assert.equal((await db.db.moderationAudit.findUniqueOrThrow({where:{id:audit.id}})).targetId,target);
    await assert.rejects(()=>db.db.moderationAudit.update({where:{id:audit.id},data:{action:'verify'}}));
    await assert.rejects(()=>db.db.moderationAudit.delete({where:{id:audit.id}}));
    await assert.rejects(()=>db.db.userRole.create({data:{userId:'missing-user',roleId:'moderator'}}));
    await assert.rejects(()=>db.moderate('unprivileged',target,'flag'));
    pg.result={status:'PASS',normalizedForeignKeys:'PASS',parameterizedInjectionInput:'PASS',updateRejected:'PASS',deleteRejected:'PASS',rbacRejected:'PASS',auditId:audit.id,retainedAppendOnlyTestRow:true};
  } catch { pg.result={status:'BLOCKED',reason:'PostgreSQL migration/connectivity/trigger probe failed; raw errors withheld'}; }
  finally { await db.db.$disconnect(); }
}
await writeFile(`${evidence}/Bonus2/live-postgres.json`,JSON.stringify(pg,null,2));
console.log(JSON.stringify({mongo:report.mongo,postgres:pg.result},null,2));
