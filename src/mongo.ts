import mongoose from 'mongoose';
import { Conflict } from './app.js';
import type { Post, PostInput } from './app.js';

export const schema = new mongoose.Schema({
  clientRequestId: { type: String, required: true }, authorUid: { type: String, required: true },
  caption: { type: String, required: true, maxlength: 500 }
}, { timestamps: true, strict: 'throw', collection: 'bonus_posts' });
schema.index({ clientRequestId: 1 }, { unique: true }); schema.index({ createdAt: -1 });

export async function mongoStore(uri: string, dbName: string) {
  if (!/^lab6_bonus_[a-z0-9_]+$/.test(dbName)) throw Error('An isolated lab6_bonus_ database is required');
  const connection = await mongoose.createConnection(uri, { dbName, serverSelectionTimeoutMS: 10000 }).asPromise();
  const model = connection.model('BonusPost', schema); await model.init();
  function record(row: { _id: mongoose.Types.ObjectId; clientRequestId: string; authorUid: string; caption: string; createdAt: Date }): Post {
    return { _id: String(row._id), clientRequestId: row.clientRequestId, authorUid: row.authorUid, caption: row.caption, createdAt: row.createdAt.toISOString() };
  }
  return { connection, model,
    async save(input: PostInput) {
      try { return { post: record(await model.create(input)), replay: false }; }
      catch (error) {
        if (!(typeof error === 'object' && error !== null && 'code' in error && error.code === 11000)) throw error;
        const old = await model.findOne({ clientRequestId: input.clientRequestId }).lean().exec();
        if (!old || old.authorUid !== input.authorUid || old.caption !== input.caption) throw new Conflict();
        return { post: record(old), replay: true };
      }
    },
    async list() { return (await model.find().sort({ createdAt: -1 }).limit(100).lean().exec()).map(record); }
  };
}
