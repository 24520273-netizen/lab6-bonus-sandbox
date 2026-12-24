import { createRoot } from 'react-dom/client';
import { startTransition, useEffect, useOptimistic, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import Pusher from 'pusher-js';
import { z } from 'zod';
import { OfflineQueue, mergeCards, batchTokens } from './client.js';
import type { Card, Intent } from './client.js';
import './style.css';
const env = import.meta.env;
const auth = env.VITE_FIREBASE_API_KEY ? getAuth(initializeApp({ apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID }, 'bonus-client')) : null;
const queue = new OfflineQueue();
const cardSchema = z.object({ _id: z.string(), clientRequestId: z.uuid(), caption: z.string() });
function App() {
  const [user, setUser] = useState<User | null>(null); const [cards, setCards] = useState<Card[]>([]);
  const [optimistic, addOptimistic] = useOptimistic(cards, (state, card: Card) => mergeCards(state, [card]));
  const [intents, setIntents] = useState<Intent[]>([]); const [message, setMessage] = useState('');
  const [stream, setStream] = useState(''); const [frames, setFrames] = useState(0); const busy = useRef(false);
  useEffect(() => auth ? onAuthStateChanged(auth, setUser) : undefined, []);
  useEffect(() => { void fetch('/api/posts').then(async r => { if (!r.ok) throw Error(); setCards(z.array(cardSchema).parse(await r.json())); }).catch(() => setMessage('API unavailable. Start the isolated Bonus API.')); }, []);
  useEffect(() => {
    if (!env.VITE_PUSHER_KEY) return;
    const p = new Pusher(env.VITE_PUSHER_KEY, { cluster: env.VITE_PUSHER_CLUSTER ?? 'ap1' });
    const channel = p.subscribe('lab6-bonus-feed');
    const receive = (data: unknown) => { const result = cardSchema.safeParse(data); if (result.success) setCards(old => mergeCards(old, [result.data])); };
    channel.bind('post-created', receive);
    return () => { channel.unbind('post-created', receive); p.unsubscribe('lab6-bonus-feed'); p.disconnect(); };
  }, []);
  async function refresh() { setIntents(user ? await queue.list(user.uid) : []); }
  async function flush() {
    if (!user) return;
    await queue.flush(user.uid, async intent => {
      if (auth?.currentUser?.uid !== intent.authorUid) throw Error('Sign-in changed');
      const token = await user.getIdToken();
      const response = await fetch('/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ clientRequestId: intent.clientRequestId, caption: intent.caption }), signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw Error(response.status === 409 ? 'Conflict' : 'Request failed');
      const card = cardSchema.parse(await response.json()); setCards(old => mergeCards(old, [card]));
    }); await refresh();
  }
  // Current user is captured per subscription; queue never sends another account's intents.
  useEffect(() => { void refresh(); if (navigator.onLine) void flush().catch(() => setMessage('Unable to read offline queue.')); const online = () => { void flush().catch(() => setMessage('Sync failed. Retry available.')); }; window.addEventListener('online', online); return () => window.removeEventListener('online', online); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!user || busy.current) return; busy.current = true;
    const form = event.currentTarget; const caption = String(new FormData(form).get('caption') ?? '').trim();
    if (!caption || caption.length > 500) { busy.current = false; return; }
    const intent = { clientRequestId: crypto.randomUUID(), authorUid: user.uid, caption };
    startTransition(async () => {
      addOptimistic({ ...intent, _id: intent.clientRequestId, pending: true });
      try { await queue.put(intent); await refresh(); form.reset(); if (navigator.onLine) await flush(); }
      catch { setMessage('Local storage failed. Your text remains available for retry.'); }
      finally { busy.current = false; }
    });
  }
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!auth) return; const form = event.currentTarget; const data = new FormData(form);
    try { await signInWithEmailAndPassword(auth, String(data.get('email')), String(data.get('password'))); form.reset(); setMessage('Signed in.'); }
    catch { setMessage('Sign-in failed.'); }
  }
  const streamJob = useRef<ReturnType<typeof batchTokens> | null>(null);
  useEffect(() => () => streamJob.current?.dispose(), []);
  function simulateStream() {
    streamJob.current?.dispose(); setStream(''); setFrames(0);
    const batch = batchTokens(t => { startTransition(() => { setStream(old => old + t); setFrames(old => old + 1); }); }); streamJob.current = batch;
    // Explicitly labelled synthetic load, never a model response or live AI evidence.
    for (let i = 0; i < 1000; i++) batch.push('token ');
  }
  const pendingCards = intents.map(i => ({ ...i, _id: i.clientRequestId, pending: true }));
  return <main><h1>Lab 6 Bonus Lab</h1><p>Isolated workspace • Bonus 1–4 • simulated test content</p>
    <section aria-labelledby="auth"><h2 id="auth">Firebase authentication</h2>{user ? <><p>Signed in</p><button onClick={() => { void signOut(auth!); }}>Sign out</button></> : auth ? <form onSubmit={login}><label htmlFor="email">Email</label><input id="email" name="email" type="email" required autoComplete="username"/><label htmlFor="password">Password</label><input id="password" name="password" type="password" required autoComplete="current-password"/><button>Sign in</button></form> : <p>Configure public Firebase settings to enable sign-in.</p>}</section>
    <section aria-labelledby="queue"><h2 id="queue">Offline evidence queue</h2><form onSubmit={submit}><label htmlFor="caption">Caption (simulated evidence)</label><textarea id="caption" name="caption" maxLength={500} required disabled={!user}/><button disabled={!user}>Queue post</button></form><button onClick={() => { void flush(); }} disabled={!user}>Retry sync</button><p role="status">{message}</p>
    {mergeCards(mergeCards(optimistic, pendingCards), cards).map(card => <article key={card.clientRequestId}><p>{card.caption}</p><strong>{card.pending ? 'Pending Sync' : 'Synced'}</strong>{card.pending && <><p>{intents.find(i => i.clientRequestId === card.clientRequestId)?.error}</p><button onClick={() => { void queue.remove(card.clientRequestId).then(refresh); }}>Cancel queued post</button></>}</article>)}</section>
    <section aria-labelledby="performance"><h2 id="performance">Token streaming performance</h2><p>Synthetic 1,000-token burst, batched per animation frame.</p><button onClick={simulateStream}>Run token burst</button><p role="status">{frames} rendered batches · {stream.length} characters</p><output aria-label="Batched text">{stream.slice(0,250)}</output></section>
    <section><h2>Bridge and reviewer</h2><p>PostgreSQL RBAC and immutable audit ledger run through the isolated CLI. Remote MCP exposes read-only preview findings. Live service proof is recorded separately.</p></section>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
