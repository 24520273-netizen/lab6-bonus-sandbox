import type { RequestHandler } from 'express';

export function sniffImage(bytes: Uint8Array, mime: string): boolean {
  const prefix = (sig: number[]) => sig.every((v, i) => bytes[i] === v);
  if (mime === 'image/jpeg') return prefix([255, 216, 255]);
  if (mime === 'image/png') return prefix([137,80,78,71,13,10,26,10]);
  if (mime === 'image/webp') return bytes.length >= 12 && Buffer.from(bytes.subarray(0,4)).toString() === 'RIFF' && Buffer.from(bytes.subarray(8,12)).toString() === 'WEBP';
  return false;
}

export function hardening(origins: string[]): RequestHandler {
  return (req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data: https://res.cloudinary.com; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.pusher.com https://*.pusher.com; frame-src https://*.firebaseapp.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
    });
    const origin = req.get('Origin');
    if (origin && !origins.includes(origin)) { res.status(403).json({ error: 'Origin forbidden' }); return; }
    if (origin) { res.set('Access-Control-Allow-Origin', origin); res.vary('Origin'); }
    if (req.method === 'OPTIONS') {
      res.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');
      res.set('Access-Control-Allow-Headers','Authorization, Content-Type');
      res.sendStatus(204); return;
    }
    next();
  };
}
