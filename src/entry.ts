import { config } from 'dotenv';
import { resolve } from 'node:path';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import Pusher from 'pusher';
import { createBonusApp } from './app.js';
import { mongoStore } from './mongo.js';
import { Bridge } from './bridge.js';
config({ path: resolve('../../apps/api/.env'), quiet: true }); config({ quiet: true, override: true });
const dbName = process.env.BONUS_MONGO_DB ?? 'lab6_bonus_development';
const store = await mongoStore(process.env.MONGODB_URI ?? '', dbName);
const firebase = initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID, credential: applicationDefault() }, 'bonus-isolated');
const bridge=process.env.DATABASE_URL?new Bridge():undefined;
const app = createBonusApp({ ...store, verify: async token => (await getAuth(firebase).verifyIdToken(token)).uid,
  origins: (process.env.BONUS_ORIGINS ?? 'http://127.0.0.1:5186').split(','),
  moderate:bridge?async(uid,target,action)=>{
    if(!/^[a-f0-9]{24}$/.test(target)||!await store.model.exists({_id:target})) throw Object.assign(Error('Target missing'),{status:400});
    return bridge.moderate(uid,target,action);
  }:undefined });
const pusher = new Pusher({ appId: process.env.PUSHER_APP_ID ?? '', key: process.env.PUSHER_KEY ?? '', secret: process.env.PUSHER_SECRET ?? '', cluster: process.env.PUSHER_CLUSTER ?? 'ap1', useTLS: true });
// Each committed insert is relayed exactly from MongoDB Change Streams, not from HTTP responses.
const stream = store.model.watch([{ $match: { operationType: 'insert' } }], { fullDocument: 'updateLookup' });
stream.on('change', change => {
  if (!('fullDocument' in change)) return;
  const d = change.fullDocument;
  void pusher.trigger('lab6-bonus-feed', 'post-created', { _id: String(d._id), clientRequestId: d.clientRequestId, caption: d.caption, createdAt: d.createdAt }).catch(() => console.error('Bonus realtime delivery failed'));
});
stream.on('error', () => console.error('Bonus Change Stream unavailable'));
const server = app.listen(Number(process.env.BONUS_PORT ?? 3186), '127.0.0.1', () => console.error('Bonus API listening on loopback'));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { server.close(); void stream.close().then(() => store.connection.close()); });
