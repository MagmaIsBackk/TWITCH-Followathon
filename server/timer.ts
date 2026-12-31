import { EventEmitter } from 'node:events';
import { defaultConfig, type Config, type Timer, type Snapshot, type EventKind } from '../shared/model.js';
import { configSchema } from './schema.js';
import { Store } from './store.js';

export class TimerService extends EventEmitter {
  constructor(private store: Store, private now = Date.now) {
    super();
    if (!store.get('config')) store.set('config', defaultConfig);
    if (!store.get('timer')) store.set('timer', { status: 'stopped', remainingMs: this.config.initialSeconds * 1000, endAt: null });
  }
  get config() { return configSchema.parse(this.store.get<Config>('config')); }
  snapshot(): Snapshot {
    const timer = this.store.get<Timer>('timer')!;
    const serverNow = this.now();
    if (timer.status === 'running') {
      timer.remainingMs = Math.max(0, timer.endAt! - serverNow);
      if (timer.remainingMs === 0) { timer.status = 'finished'; timer.endAt = null; this.store.set('timer', timer); }
    }
    return { ...timer, serverNow, overlay: this.config.overlay };
  }
  private cap(ms: number) { const c = this.config; return Math.max(0, Math.min(ms, c.maxEnabled ? c.maxSeconds * 1000 : 31_536_000_000)); }
  private save(timer: Timer, ms: number, now: number) {
    timer.remainingMs = this.cap(ms);
    if (timer.remainingMs === 0 && timer.status === 'running') timer.status = 'finished';
    timer.endAt = timer.status === 'running' ? now + timer.remainingMs : null;
    this.store.set('timer', { status: timer.status, remainingMs: timer.remainingMs, endAt: timer.endAt });
  }
  command(action: string, seconds = 0) {
    const event = this.store.transaction(() => {
      const t = this.snapshot(); const before = t.remainingMs;
      switch (action) {
        case 'start': case 'resume': if (t.remainingMs > 0) t.status = 'running'; break;
        case 'pause': if (t.status === 'running') t.status = 'paused'; break;
        case 'stop': t.status = 'stopped'; break;
        case 'reset': t.status = 'stopped'; t.remainingMs = this.config.initialSeconds * 1000; break;
        case 'add': t.remainingMs += seconds * 1000; break;
        case 'remove': t.remainingMs -= seconds * 1000; break;
        case 'set': t.remainingMs = seconds * 1000; break;
        default: throw new Error('Commande inconnue');
      }
      this.save(t, t.remainingMs, t.serverNow);
      return this.store.addEvent({ eventId: null, at: t.serverNow, user: 'Admin', kind: action === 'add' ? 'manual' : action,
        quantity: 1, addedMs: t.remainingMs - before, requestedMs: (action === 'remove' ? -1 : 1) * seconds * 1000, test: false, channel: null });
    });
    this.emit('change', this.snapshot()); this.emit('event', event);
    return this.snapshot();
  }
  configure(input: unknown) {
    const config = configSchema.parse(input);
    this.store.transaction(() => {
      const t = this.snapshot(); this.store.set('config', config); this.save(t, t.remainingMs, t.serverNow);
    });
    this.emit('change', this.snapshot());
    return config;
  }
  credit(kind: EventKind, quantity: number, user: string, eventId: string, test = false, channel: string | null = null) {
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1_000_000) throw new Error('Quantité invalide');
    const event = this.store.transaction(() => {
      if (this.store.hasEvent(eventId)) return null;
      const rules = this.config.rules;
      const requestedMs = Math.round((kind === 'bits' ? quantity / rules.bitsUnit * rules.bits : rules[kind] * quantity) * 1000);
      const t = this.snapshot(); const before = t.remainingMs;
      this.save(t, before + requestedMs, t.serverNow);
      return this.store.addEvent({ eventId, at: t.serverNow, user: user.slice(0, 100), kind, quantity, requestedMs, addedMs: t.remainingMs - before, test, channel: channel?.slice(0, 100) ?? null });
    });
    if (event) { this.emit('change', this.snapshot()); this.emit('event', event); }
    return event;
  }
}
