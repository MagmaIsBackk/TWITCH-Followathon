import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { z } from 'zod';
import { Store } from './store.js';
import type { Env } from './env.js';

export const scopes = ['moderator:read:followers', 'channel:read:subscriptions', 'bits:read'];
export const maxChannels = 20;
export type Account = { id: string; login: string; display_name: string; profile_image_url: string };
/** claim: first install with SETUP_KEY · join: invite link · login: already a member of the group. */
export type Intent = 'claim' | 'join' | 'login';
type Tokens = { access_token: string; refresh_token: string; expiresAt: number };
const tokenSchema = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1), expires_in: z.number().positive() });
const deviceSchema = z.object({ device_code: z.string().min(1), user_code: z.string().min(1), verification_uri: z.string().url(), expires_in: z.number().positive(), interval: z.number().positive() });
export type DeviceStart = z.infer<typeof deviceSchema>;
export class TwitchError extends Error { constructor(public status: number, message: string) { super(message); } }
export class Vault {
  private key: Buffer;
  constructor(secret: string) { this.key = createHash('sha256').update(`followathon:tokens:${secret}`).digest(); }
  encrypt(value: unknown) {
    const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const content = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), content]).toString('base64');
  }
  decrypt<T>(value: string): T {
    const data = Buffer.from(value, 'base64'); const decipher = createDecipheriv('aes-256-gcm', this.key, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString());
  }
}
/** Tokens and accounts of every channel in the group. Events: connected(id), disconnected(id), removed(id). */
export class TwitchService extends EventEmitter {
  private vault: Vault; private refreshing = new Map<string, Promise<string>>(); private generations = new Map<string, number>();
  constructor(private store: Store, private env: Env, private request: typeof fetch = fetch) {
    super(); this.vault = new Vault(env.SESSION_SECRET);
    const legacy = store.get<Account>('account');
    if (legacy && !store.get('channels')) store.transaction(() => {
      store.set('channels', [legacy]);
      const tokens = store.get<string>('tokens'); if (tokens) store.set(`tokens:${legacy.id}`, tokens);
      store.delete('tokens'); store.delete('account');
    });
  }
  get configured() { return !!this.env.TWITCH_CLIENT_ID; }
  get owner() { return this.store.get<string>('owner'); }
  get channels() { return this.store.get<Account[]>('channels') ?? []; }
  channel(id: string) { return this.channels.find(c => c.id === id); }
  connected(id: string) { return !!this.store.get<string>(`tokens:${id}`); }
  private generation(id: string) { return this.generations.get(id) ?? 0; }
  private tokens(id: string) { const raw = this.store.get<string>(`tokens:${id}`); if (!raw) throw new TwitchError(401, 'Reconnectez votre compte Twitch.'); return this.vault.decrypt<Tokens>(raw); }
  private async tokenRequest(params: Record<string, string>) {
    const r = await this.request('https://id.twitch.tv/oauth2/token', { method: 'POST', signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ client_id: this.env.TWITCH_CLIENT_ID,
        ...(this.env.TWITCH_CLIENT_SECRET ? { client_secret: this.env.TWITCH_CLIENT_SECRET } : {}), ...params }) });
    if (!r.ok) {
      const message = z.object({ message: z.string() }).safeParse(await r.json().catch(() => null));
      throw new TwitchError(r.status, message.success ? message.data.message : `Échange OAuth refusé (${r.status}).`);
    }
    const t = tokenSchema.parse(await r.json());
    return { access_token: t.access_token, refresh_token: t.refresh_token, expiresAt: Date.now() + t.expires_in * 1000 };
  }
  /** Device Code flow: no redirect URL, so it works over plain HTTP from any address. */
  async startDevice(): Promise<DeviceStart> {
    const r = await this.request('https://id.twitch.tv/oauth2/device', { method: 'POST', signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ client_id: this.env.TWITCH_CLIENT_ID, scopes: scopes.join(' ') }) });
    if (!r.ok) throw new TwitchError(r.status, `Twitch refuse la connexion (${r.status}). Vérifiez le Client ID.`);
    return deviceSchema.parse(await r.json());
  }
  /** Returns null while the user has not yet entered the code on Twitch. */
  async pollDevice(deviceCode: string, intent: Intent): Promise<Account | null> {
    let t: Tokens;
    try { t = await this.tokenRequest({ device_code: deviceCode, scopes: scopes.join(' '), grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }); }
    catch (e) {
      if (e instanceof TwitchError && e.status === 400 && /authorization_pending|slow_down/.test(e.message)) return null;
      if (e instanceof TwitchError && e.status === 400) throw new TwitchError(410, 'Code expiré ou refusé. Recommencez.');
      throw e;
    }
    return this.login(t, intent);
  }
  private async login(t: Tokens, intent: Intent) {
    try {
      const validation = await this.validateAccess(t.access_token);
      const result = await this.helix(null, 'users', {}, t.access_token);
      const account = z.object({ data: z.array(z.object({ id: z.string(), login: z.string(), display_name: z.string(), profile_image_url: z.string().url() })).min(1) }).parse(result).data[0];
      const owner = this.owner; const known = !!this.channel(account.id);
      if (validation.user_id !== account.id) throw new TwitchError(403, 'Compte Twitch incohérent.');
      if (owner ? !known && intent !== 'join' : intent !== 'claim') throw new TwitchError(403, 'Ce compte ne fait pas partie du groupe. Demandez le lien d’invitation.');
      if (!known && this.channels.length >= maxChannels) throw new TwitchError(403, `Le groupe est complet (${maxChannels} chaînes).`);
      this.generations.set(account.id, this.generation(account.id) + 1);
      this.store.transaction(() => {
        if (!owner) this.store.set('owner', account.id);
        this.store.set('channels', known ? this.channels.map(c => c.id === account.id ? account : c) : [...this.channels, account]);
        this.store.set(`tokens:${account.id}`, this.vault.encrypt(t));
      });
      this.emit('connected', account.id); return account;
    } catch (e) { await this.revoke(t.access_token).catch(() => {}); throw e; }
  }
  async access(id: string) { const t = this.tokens(id); return t.expiresAt < Date.now() + 60000 ? this.refresh(id) : t.access_token; }
  async refresh(id: string): Promise<string> {
    const pending = this.refreshing.get(id); if (pending) return pending;
    const generation = this.generation(id);
    const promise = (async () => {
      try {
        const t = await this.tokenRequest({ grant_type: 'refresh_token', refresh_token: this.tokens(id).refresh_token });
        if (generation !== this.generation(id)) throw new TwitchError(401, 'Connexion remplacée.');
        this.store.set(`tokens:${id}`, this.vault.encrypt(t)); return t.access_token;
      } catch (e) {
        if (generation === this.generation(id) && e instanceof TwitchError && [400, 401, 403].includes(e.status)) this.invalidate(id);
        throw e;
      } finally { this.refreshing.delete(id); }
    })();
    this.refreshing.set(id, promise);
    return promise;
  }
  private async validateAccess(access: string) {
    const r = await this.request('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: `OAuth ${access}` }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new TwitchError(r.status, 'Token Twitch invalide.');
    const v = z.object({ client_id: z.string(), user_id: z.string(), scopes: z.array(z.string()) }).parse(await r.json());
    if (v.client_id !== this.env.TWITCH_CLIENT_ID || scopes.some(s => !v.scopes.includes(s))) throw new TwitchError(403, 'Autorisations Twitch manquantes : reconnectez le compte.');
    return v;
  }
  async validate(id: string) {
    try {
      let v;
      try { v = await this.validateAccess(await this.access(id)); }
      catch (e) { if (!(e instanceof TwitchError) || e.status !== 401) throw e; v = await this.validateAccess(await this.refresh(id)); }
      if (v.user_id !== id) throw new TwitchError(403, 'Compte Twitch inattendu.');
      return v;
    } catch (e) { if (e instanceof TwitchError && [401, 403].includes(e.status)) this.invalidate(id); throw e; }
  }
  /** `id` selects whose token is used; null requires an explicit access token. */
  async helix(id: string | null, path: string, init: RequestInit = {}, explicitAccess?: string): Promise<unknown> {
    const call = (access: string) => this.request(`https://api.twitch.tv/helix/${path}`, { ...init, signal: AbortSignal.timeout(10000),
      headers: { ...init.headers, Authorization: `Bearer ${access}`, 'Client-Id': this.env.TWITCH_CLIENT_ID, 'Content-Type': 'application/json' } });
    let r = await call(explicitAccess ?? await this.access(id!));
    if (r.status === 401 && !explicitAccess) r = await call(await this.refresh(id!));
    if (!r.ok) throw new TwitchError(r.status, `API Twitch : ${r.status}. Vérifiez les permissions et l’éligibilité de la chaîne.`);
    return r.status === 204 ? null : r.json();
  }
  invalidate(id: string) {
    this.generations.set(id, this.generation(id) + 1); this.store.delete(`tokens:${id}`); this.store.clearSessions(id); this.emit('disconnected', id);
  }
  private async revoke(token: string) {
    const r = await this.request('https://id.twitch.tv/oauth2/revoke', { method: 'POST', signal: AbortSignal.timeout(10000), body: new URLSearchParams({ client_id: this.env.TWITCH_CLIENT_ID, token }) });
    if (!r.ok) throw new TwitchError(r.status, 'Révocation Twitch indisponible.');
  }
  /** Revokes tokens but keeps the channel in the group so it can log back in. */
  async disconnect(id: string) {
    const tokens = this.connected(id) ? this.tokens(id) : undefined;
    this.invalidate(id);
    if (tokens) { await this.revoke(tokens.access_token); await this.revoke(tokens.refresh_token); }
  }
  /** Removes a member from the group. The owner cannot be removed. */
  async remove(id: string) {
    if (id === this.owner) throw new TwitchError(403, 'L’organisateur ne peut pas être retiré.');
    let error: unknown;
    try { await this.disconnect(id); } catch (e) { error = e; }
    this.store.set('channels', this.channels.filter(c => c.id !== id)); this.emit('removed', id);
    if (error) throw error;
  }
}
