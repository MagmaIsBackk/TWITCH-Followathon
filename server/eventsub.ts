import WebSocket from 'ws';
import { z } from 'zod';
import type { EventKind } from '../shared/model.js';
import { TimerService } from './timer.js';
import { TwitchService } from './twitch.js';

export const subscriptions = [ ['channel.follow', '2'], ['channel.subscribe', '1'], ['channel.subscription.message', '1'], ['channel.subscription.gift', '1'], ['channel.cheer', '1'] ] as const;
const baseEvent = z.object({ broadcaster_user_id: z.string(), user_name: z.string().nullable().optional(), is_anonymous: z.boolean().optional() });
/** Called only for frames received over Twitch's authenticated TLS connection. */
export function normalizeEvent(type: string, raw: unknown, owner: string): { kind: EventKind; quantity: number; user: string } | null {
  const base = baseEvent.parse(raw); if (base.broadcaster_user_id !== owner) return null;
  const user = base.is_anonymous ? 'Anonyme' : base.user_name || 'Anonyme';
  switch (type) {
    case 'channel.follow': return { kind: 'follow', quantity: 1, user };
    case 'channel.subscribe': {
      const e = z.object({ is_gift: z.boolean(), tier: z.enum(['1000', '2000', '3000']) }).parse(raw);
      if (e.is_gift) return null; // Count gifts exclusively through channel.subscription.gift.
      return { kind: ({ '1000': 'tier1', '2000': 'tier2', '3000': 'tier3' } as const)[e.tier], quantity: 1, user };
    }
    case 'channel.subscription.message': {
      const e = z.object({ cumulative_months: z.number().int().positive() }).parse(raw);
      if (e.cumulative_months <= 1) return null;
      return { kind: 'resub', quantity: 1, user };
    }
    case 'channel.subscription.gift': return { kind: 'gift', quantity: z.object({ total: z.number().int().positive().max(1_000_000) }).parse(raw).total, user };
    case 'channel.cheer': return { kind: 'bits', quantity: z.object({ bits: z.number().int().positive().max(1_000_000) }).parse(raw).bits, user };
    default: return null;
  }
}
const envelope = z.object({ metadata: z.object({ message_id: z.string().min(1), message_type: z.string(), message_timestamp: z.string() }), payload: z.record(z.string(), z.unknown()) });
const sessionPayload = z.object({ session: z.object({ id: z.string(), keepalive_timeout_seconds: z.number().nullable().optional(), reconnect_url: z.string().nullable().optional() }) });
const notification = z.object({ subscription: z.object({ id: z.string(), type: z.string(), version: z.string(), condition: z.object({ broadcaster_user_id: z.string() }) }), event: z.unknown() });
export class EventSub {
  status = 'Déconnecté'; errors: string[] = []; private active?: WebSocket; private sockets = new Set<WebSocket>();
  private retry?: NodeJS.Timeout; private stopped = true; private attempts = 0;
  private accepted = new Map<string, string>(); private epoch = 0;
  constructor(private twitch: TwitchService, private timer: TimerService, readonly channel: string,
    private socketFactory: (url: string) => WebSocket = url => new WebSocket(url, { handshakeTimeout: 10000, maxPayload: 1_048_576 })) {}
  start() { this.stop(); this.stopped = false; this.status = 'Connexion…'; this.connect(); }
  stop() {
    this.stopped = true; this.epoch++; clearTimeout(this.retry); this.retry = undefined;
    this.active = undefined; for (const ws of this.sockets) ws.terminate(); this.sockets.clear(); this.accepted.clear(); this.status = 'Déconnecté';
  }
  private schedule() {
    if (this.stopped || this.retry || !this.twitch.connected(this.channel)) return;
    this.status = 'Reconnexion…';
    this.retry = setTimeout(() => { this.retry = undefined; this.connect(); }, Math.min(30000, 1000 * 2 ** Math.min(this.attempts++, 5)) + Math.random() * 500);
  }
  private connect(url = 'wss://eventsub.wss.twitch.tv/ws', migrating = false) {
    if (this.stopped) return;
    const generation = this.epoch;
    const old = this.active;
    const ws = this.socketFactory(url);
    this.sockets.add(ws);
    let watchdog: NodeJS.Timeout; let timeout = 15000; let subscribing = false;
    const pending: string[] = [];
    const arm = () => { clearTimeout(watchdog); watchdog = setTimeout(() => ws.terminate(), timeout); };
    arm();
    ws.on('message', data => {
      arm();
      void (async () => {
        const m = envelope.parse(JSON.parse(data.toString()));
        if (this.stopped || generation !== this.epoch) return;
        if (m.metadata.message_type === 'session_welcome') {
          const s = sessionPayload.parse(m.payload).session;
          timeout = (s.keepalive_timeout_seconds ?? 10) * 1000 + 2000; arm();
          this.active = ws; this.attempts = 0; clearTimeout(this.retry); this.retry = undefined;
          if (migrating) { old?.close(); this.status = this.errors.length ? 'Partiel' : 'Connecté'; }
          else {
            if (old && old !== ws) old.close();
            this.accepted.clear(); this.errors = []; subscribing = true;
            await Promise.all(subscriptions.map(async ([type, version]) => {
              try {
                const condition = { broadcaster_user_id: this.channel, ...(type === 'channel.follow' ? { moderator_user_id: this.channel } : {}) };
                const response = await this.twitch.helix(this.channel, 'eventsub/subscriptions', { method: 'POST', body: JSON.stringify({ type, version, condition, transport: { method: 'websocket', session_id: s.id } }) });
                const entry = z.object({ data: z.array(z.object({ id: z.string() })).min(1) }).parse(response).data[0];
                if (generation === this.epoch && this.active === ws) this.accepted.set(entry.id, type);
              } catch (e) { if (generation === this.epoch) this.errors.push(`${type} : ${e instanceof Error ? e.message : 'Erreur'}`); }
            }));
            if (generation !== this.epoch || this.active !== ws) return;
            this.status = this.errors.length ? 'Partiel' : 'Connecté'; subscribing = false;
            for (const frame of pending.splice(0)) ws.emit('message', Buffer.from(frame));
            // Retry transient subscription failures; permission failures remain visible until corrected.
            if (this.errors.some(e => /429|50\d|fetch|timeout|aborted/i.test(e))) ws.close();
          }
        } else if (m.metadata.message_type === 'session_reconnect') {
          const reconnect = sessionPayload.parse(m.payload).session.reconnect_url;
          if (!reconnect) throw new Error('URL de reconnexion manquante');
          const u = new URL(reconnect);
          if (u.protocol !== 'wss:' || u.hostname !== 'eventsub.wss.twitch.tv' || u.username || u.password || (u.port && u.port !== '443')) throw new Error('URL EventSub invalide');
          this.status = 'Reconnexion…'; this.connect(reconnect, true);
        } else if (m.metadata.message_type === 'notification') {
          if (subscribing) { if (pending.length < 1000) pending.push(data.toString()); return; }
          const p = notification.parse(m.payload);
          if (this.accepted.get(p.subscription.id) !== p.subscription.type || p.subscription.condition.broadcaster_user_id !== this.channel) return;
          if (!subscriptions.some(([type, version]) => type === p.subscription.type && version === p.subscription.version)) return;
          if (!Number.isFinite(Date.parse(m.metadata.message_timestamp))) return;
          const event = normalizeEvent(p.subscription.type, p.event, this.channel);
          if (event) this.timer.credit(event.kind, event.quantity, event.user, m.metadata.message_id, false, this.twitch.channel(this.channel)?.display_name ?? null);
        } else if (m.metadata.message_type === 'revocation') {
          const p = z.object({ subscription: z.object({ id: z.string(), type: z.string(), status: z.string() }) }).parse(m.payload);
          this.accepted.delete(p.subscription.id); this.errors.push(`${p.subscription.type} : ${p.subscription.status}`); this.status = 'Partiel';
          if (p.subscription.status === 'authorization_revoked' || p.subscription.status === 'user_removed') this.twitch.invalidate(this.channel);
        }
      })().catch(() => { this.errors = ['Message EventSub invalide ou connexion interrompue.']; });
    });
    ws.on('error', () => { /* close handles retry; never log tokens or reconnect URLs */ });
    ws.on('close', () => {
      clearTimeout(watchdog); this.sockets.delete(ws);
      if (this.stopped || generation !== this.epoch) return;
      if (this.active === ws) { this.active = undefined; this.schedule(); }
      else if (!this.active || (migrating && this.active === old)) this.schedule();
    });
  }
  get diagnostics() { return { status: this.status, subscriptions: this.accepted.size, errors: this.errors }; }
}
