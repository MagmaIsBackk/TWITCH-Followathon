import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { z } from 'zod';
import { Store, SessionStore } from './store.js';
import { TimerService } from './timer.js';
import { TwitchService, TwitchError, type Intent } from './twitch.js';
import { EventSub, subscriptions } from './eventsub.js';
import { eventKinds, type HistoryEvent } from '../shared/model.js';
import type { Env } from './env.js';

declare module 'express-session' {
  interface SessionData { user?: string; csrf?: string; setup?: boolean; join?: boolean; device?: { code: string; intent: Intent; expiresAt: number }; }
}
export function constantEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y);
}
export function createApplication(env: Env, request: typeof fetch = fetch) {
  const store = new Store(env.DATABASE_PATH); const timer = new TimerService(store);
  const twitch = new TwitchService(store, env, request);
  const eventsubs = new Map<string, EventSub>();
  const eventsub = (id: string) => { let e = eventsubs.get(id); if (!e) { e = new EventSub(twitch, timer, id); eventsubs.set(id, e); } return e; };
  const app = express(); const http = createServer(app); const origin = new URL(env.APP_URL).origin;
  // The host also opens the dashboard on this PC through localhost.
  const origins = new Set([origin, `http://localhost:${env.PORT}`, `http://127.0.0.1:${env.PORT}`]);
  if (env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ strictTransportSecurity: origin.startsWith('https:'), contentSecurityPolicy: env.NODE_ENV === 'production' ? { directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'https://static-cdn.jtvnw.net', 'data:'], connectSrc: ["'self'"],
    upgradeInsecureRequests: origin.startsWith('https:') ? [] : null
  } } : false }));
  app.use(express.json({ limit: '16kb' }));
  app.use(session({ name: 'followathon.sid', secret: env.SESSION_SECRET, resave: false, saveUninitialized: false,
    store: new SessionStore(store), cookie: { httpOnly: true, sameSite: 'lax', secure: origin.startsWith('https:'), maxAge: 7 * 86400000 } }));
  app.use(['/api', '/auth'], (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const authLimit = rateLimit({ windowMs: 15 * 60000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Trop de tentatives. Réessayez dans 15 minutes.' } });
  app.use(['/api/setup', '/api/join', '/api/device/start'], authLimit);
  app.use('/api/device/poll', rateLimit({ windowMs: 15 * 60000, limit: 400, standardHeaders: 'draft-8', legacyHeaders: false }));
  app.use('/api', (req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const csrf = req.get('X-CSRF-Token');
      if (!origins.has(req.get('origin') ?? '') || !csrf || !req.session.csrf || !constantEqual(csrf, req.session.csrf)) {
        res.status(403).json({ error: 'Session expirée ou requête non autorisée. Actualisez la page.' }); return;
      }
    }
    next();
  });
  const invite = () => { let code = store.get<string>('invite'); if (!code) { code = randomBytes(16).toString('hex'); store.set('invite', code); } return code; };
  const me = (req: express.Request) => { const id = req.session.user; return id && twitch.channel(id) && twitch.connected(id) ? id : undefined; };
  const isOwner = (req: express.Request) => !!me(req) && me(req) === twitch.owner;
  const save = (req: express.Request) => new Promise<void>((resolve, reject) => req.session.save(e => e ? reject(e) : resolve()));
  app.get('/api/session', (req, res) => {
    req.session.csrf ??= randomBytes(24).toString('hex');
    const id = me(req);
    res.json({ authenticated: !!id, owner: isOwner(req), csrf: req.session.csrf, configured: twitch.configured, appUrl: origin,
      needsSetup: !twitch.owner && !req.session.setup, joining: !!req.session.join, account: id ? twitch.channel(id) : null });
  });
  app.post('/api/setup', (req, res) => {
    const { key } = z.object({ key: z.string().max(256) }).strict().parse(req.body);
    if (twitch.owner || !constantEqual(key, env.SETUP_KEY)) { res.status(403).json({ error: 'Code d’installation incorrect ou installation déjà terminée.' }); return; }
    req.session.setup = true; res.json({ ok: true });
  });
  app.post('/api/join', (req, res) => {
    const { code } = z.object({ code: z.string().max(256) }).strict().parse(req.body);
    if (!twitch.owner || !constantEqual(code, invite())) { res.status(403).json({ error: 'Lien d’invitation invalide ou remplacé. Demandez-en un nouveau à l’organisateur.' }); return; }
    req.session.join = true; res.json({ ok: true });
  });
  app.post('/api/device/start', async (req, res) => {
    if (!twitch.configured) { res.status(503).json({ error: 'Renseignez les identifiants Twitch dans .env puis redémarrez le serveur.' }); return; }
    if (!twitch.owner && !req.session.setup) { res.status(403).json({ error: 'Saisissez d’abord le code de première installation.' }); return; }
    const intent: Intent = req.session.setup ? 'claim' : req.session.join ? 'join' : 'login';
    try {
      const d = await twitch.startDevice();
      req.session.device = { code: d.device_code, intent, expiresAt: Date.now() + d.expires_in * 1000 }; await save(req);
      res.json({ userCode: d.user_code, verificationUri: d.verification_uri, interval: d.interval, expiresIn: d.expires_in });
    } catch { res.status(502).json({ error: 'Twitch est injoignable ou refuse la demande. Vérifiez le Client ID.' }); }
  });
  app.post('/api/device/poll', async (req, res) => {
    const device = req.session.device;
    if (!device || device.expiresAt < Date.now()) { delete req.session.device; res.status(410).json({ error: 'Le code a expiré. Recommencez.' }); return; }
    try {
      const account = await twitch.pollDevice(device.code, device.intent);
      if (!account) { res.json({ pending: true }); return; }
      await new Promise<void>((resolve, reject) => req.session.regenerate(e => e ? reject(e) : resolve()));
      req.session.user = account.id; req.session.csrf = randomBytes(24).toString('hex'); await save(req);
      res.json({ ok: true });
    } catch (error) {
      delete req.session.device;
      const known = error instanceof TwitchError && [403, 410].includes(error.status);
      res.status(known ? (error as TwitchError).status : 502).json({ error: known ? (error as Error).message : 'Connexion Twitch impossible. Réessayez.' });
    }
  });
  app.use('/dashboard', (req, res, next) => { if (!me(req)) { res.redirect('/'); return; } next(); });
  app.use('/api/admin', (req, res, next) => { if (!me(req)) { res.status(401).json({ error: 'Connectez votre compte Twitch.' }); return; } next(); });
  app.use('/api/admin', rateLimit({ windowMs: 60000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false }));
  const ownerOnly: express.RequestHandler = (req, res, next) => { if (!isOwner(req)) { res.status(403).json({ error: 'Réservé à l’organisateur du groupe.' }); return; } next(); };
  const io = new Server(http, { serveClient: false, maxHttpBufferSize: 16384,
    allowRequest: (req, done) => done(null, !req.headers.origin || origins.has(req.headers.origin)) });
  let overlays = 0;
  io.on('connection', socket => {
    const overlay = socket.handshake.auth.role === 'overlay';
    if (overlay) overlays++;
    socket.emit('snapshot', timer.snapshot());
    socket.on('disconnect', () => { if (overlay) overlays--; });
    // Deliberately no inbound commands: all mutations go through authenticated HTTP.
  });
  timer.on('change', s => io.emit('snapshot', s));
  timer.on('event', (e: HistoryEvent) => {
    if (e.addedMs > 0) io.emit('alert', { id: e.id, user: e.user, kind: e.kind, quantity: e.quantity, addedMs: e.addedMs, test: e.test, channel: e.channel });
  });
  const channels = () => twitch.channels.map(c => ({ ...c, owner: c.id === twitch.owner, connected: twitch.connected(c.id),
    eventsub: eventsubs.get(c.id)?.diagnostics ?? { status: 'Déconnecté', subscriptions: 0, errors: [] } }));
  const diagnostics = () => ({ overlays, websocket: true, timer: timer.snapshot().status, expected: subscriptions.length });
  app.get('/api/admin/state', (req, res) => {
    const id = me(req)!;
    res.json({ config: timer.config, snapshot: timer.snapshot(), history: store.history(), diagnostics: diagnostics(), channels: channels(),
      account: twitch.channel(id), owner: isOwner(req), invite: isOwner(req) ? `${origin}/rejoindre?code=${invite()}` : null });
  });
  app.get('/api/admin/events', (req, res) => {
    const before = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).parse(req.query.before ?? Number.MAX_SAFE_INTEGER);
    res.json(store.history(before));
  });
  app.post('/api/admin/timer', (req, res) => {
    const data = z.object({ action: z.enum(['start', 'pause', 'resume', 'stop', 'reset', 'add', 'remove', 'set']), seconds: z.number().int().min(0).max(31_536_000).default(0) }).strict().parse(req.body);
    res.json(timer.command(data.action, data.seconds));
  });
  app.put('/api/admin/config', (req, res) => res.json(timer.configure(req.body)));
  app.post('/api/admin/simulate', (req, res) => {
    const data = z.object({ kind: z.enum(eventKinds), quantity: z.number().int().min(1).max(10000).default(1), user: z.string().trim().min(1).max(50).default('Viewer123'), channel: z.string().max(50).optional() }).strict().parse(req.body);
    if (!['gift', 'bits'].includes(data.kind) && data.quantity !== 1) { res.status(400).json({ error: 'Quantité attendue : 1.' }); return; }
    const channel = twitch.channel(data.channel ?? me(req)!)?.display_name ?? null;
    res.json(timer.credit(data.kind, data.quantity, data.user, `test:${randomUUID()}`, true, channel));
  });
  app.post('/api/admin/test-connection', async (_req, res) => {
    const checks: { name: string; ok: boolean; detail: string }[] = [];
    await Promise.all(twitch.channels.map(async c => {
      const sub = eventsubs.get(c.id)?.diagnostics;
      try { await twitch.validate(c.id); checks.push({ name: c.display_name, ok: sub?.status === 'Connecté', detail: `Token valide · EventSub ${sub?.status ?? 'Déconnecté'} · ${sub?.subscriptions ?? 0}/${subscriptions.length} événements` }); }
      catch { checks.push({ name: c.display_name, ok: false, detail: 'Token invalide : cette chaîne doit se reconnecter.' }); }
    }));
    checks.push({ name: 'Serveur WebSocket', ok: true, detail: `${io.engine.clientsCount} client(s)` },
      { name: 'Overlay OBS', ok: overlays > 0, detail: `${overlays} page(s) overlay connectée(s)` });
    res.json(checks);
  });
  app.post('/api/admin/invite', ownerOnly, (_req, res) => { store.delete('invite'); res.json({ invite: `${origin}/rejoindre?code=${invite()}` }); });
  app.delete('/api/admin/channels/:id', ownerOnly, async (req, res) => {
    const id = z.string().max(50).parse(req.params.id);
    if (!twitch.channel(id) || id === twitch.owner) { res.status(400).json({ error: 'Cette chaîne ne peut pas être retirée.' }); return; }
    let warning: string | undefined;
    try { await twitch.remove(id); } catch { warning = 'Chaîne retirée. Twitch était injoignable pour révoquer son autorisation.'; }
    res.json({ ok: true, warning });
  });
  /** The owner keeps ownership when disconnecting; a member leaves the group. */
  app.post('/api/admin/disconnect', async (req, res) => {
    const id = me(req)!; let warning: string | undefined;
    try { if (id === twitch.owner) await twitch.disconnect(id); else await twitch.remove(id); }
    catch { warning = 'Compte déconnecté localement. Twitch est injoignable : retirez aussi l’application dans les connexions Twitch pour confirmer la révocation distante.'; }
    req.session.destroy(() => res.json({ ok: true, warning }));
  });
  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Route inconnue.' }));
  const errors: express.ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof z.ZodError) { res.status(400).json({ error: 'Données invalides.', fields: err.issues.map(i => i.path.join('.')) }); return; }
    const badJson = err instanceof SyntaxError && 'body' in err;
    res.status(badJson ? 400 : 500).json({ error: badJson ? 'JSON invalide.' : 'Une erreur serveur est survenue.' });
  };
  twitch.on('connected', (id: string) => eventsub(id).start());
  twitch.on('disconnected', (id: string) => eventsubs.get(id)?.stop());
  twitch.on('removed', (id: string) => { eventsubs.get(id)?.stop(); eventsubs.delete(id); });
  const validating = new Set<string>();
  const validate = async () => {
    await Promise.all(twitch.channels.filter(c => twitch.connected(c.id) && !validating.has(c.id)).map(async c => {
      validating.add(c.id);
      try { await twitch.validate(c.id); if (eventsub(c.id).status === 'Déconnecté') eventsub(c.id).start(); }
      catch { console.warn(`Validation Twitch indisponible pour ${c.display_name}. Consultez le dashboard.`); }
      finally { validating.delete(c.id); }
    }));
  };
  const tick = setInterval(() => io.emit('snapshot', timer.snapshot()), 1000);
  // More frequent than Twitch's hourly validation requirement; also refreshes expiring tokens.
  const validation = setInterval(() => void validate(), 60000);
  return { app, http, io, store, timer, twitch, eventsubs, errors, start: validate,
    async close() { clearInterval(tick); clearInterval(validation); for (const e of eventsubs.values()) e.stop(); await new Promise<void>(resolve => io.close(() => resolve())); store.close(); } };
}
