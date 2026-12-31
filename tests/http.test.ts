import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { io as client } from 'socket.io-client';
import { createApplication } from '../server/app.js';
import { testEnv, twitchMock } from './helpers.js';
import type { Alert, Snapshot } from '../shared/model.js';
test('device login, invite, CSRF, roles, private data and realtime overlay', { timeout: 15000 }, async () => {
  const mock = twitchMock(); const app = createApplication(testEnv(), mock.request);
  app.twitch.removeAllListeners('connected'); // This HTTP test mocks OAuth; EventSub has its own transport tests.
  app.app.use(app.errors); app.http.listen(0, '127.0.0.1'); await once(app.http, 'listening');
  const base = `http://127.0.0.1:${(app.http.address() as { port: number }).port}`;
  /** One cookie jar per simulated browser. */
  function browser() {
    const jar = { cookie: '', csrf: '' };
    const request = async (path: string, method = 'GET', body?: unknown, extra: Record<string, string> = {}) => {
      const r = await fetch(base + path, { method, redirect: 'manual', headers: { Cookie: jar.cookie, Origin: 'http://localhost:3000', 'Content-Type': 'application/json', 'X-CSRF-Token': jar.csrf, ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
      const setCookie = r.headers.get('set-cookie'); if (setCookie) jar.cookie = setCookie.split(';')[0]; return r;
    };
    const session = async () => { const s = await (await request('/api/session')).json(); jar.csrf = s.csrf; return s; };
    return { request, session };
  }
  const host = browser(); const friend = browser(); const request = host.request;
  const socket = client(base, { auth: { role: 'overlay' }, autoConnect: false, transports: ['websocket'] });
  try {
    assert.equal((await request('/api/admin/state')).status, 401);
    assert.equal((await request('/dashboard')).headers.get('location'), '/');
    assert.equal((await host.session()).needsSetup, true);
    assert.equal((await request('/api/device/start', 'POST')).status, 403);
    assert.equal((await request('/api/setup', 'POST', { key: 'k'.repeat(32) }, { 'X-CSRF-Token': 'bad' })).status, 403);
    assert.equal((await request('/api/setup', 'POST', { key: 'k'.repeat(32) }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await request('/api/setup', 'POST', { key: 'k'.repeat(32) })).status, 200);
    const device = await (await request('/api/device/start', 'POST')).json();
    assert.equal(device.userCode, 'ABCDEFGH'); assert.ok(!('device_code' in device) && !JSON.stringify(device).includes('"device"'));
    mock.state.pending = true; assert.deepEqual(await (await request('/api/device/poll', 'POST')).json(), { pending: true }); mock.state.pending = false;
    assert.deepEqual(await (await request('/api/device/poll', 'POST')).json(), { ok: true });
    const authSession = await host.session(); assert.equal(authSession.authenticated, true); assert.equal(authSession.owner, true);
    assert.ok(!JSON.stringify(authSession).includes('private-access'));
    const hostState = await (await request('/api/admin/state')).json();
    const code = new URL(hostState.invite).searchParams.get('code')!;

    // A friend without the invite cannot join; with it, their channel joins the group.
    mock.state.user = '456'; await friend.session();
    assert.equal((await friend.request('/api/device/start', 'POST')).status, 200);
    assert.equal((await friend.request('/api/device/poll', 'POST')).status, 403);
    assert.equal((await friend.request('/api/join', 'POST', { code: 'wrong' })).status, 403);
    assert.equal((await friend.request('/api/join', 'POST', { code })).status, 200);
    await friend.request('/api/device/start', 'POST'); assert.equal((await friend.request('/api/device/poll', 'POST')).status, 200);
    await friend.session(); const friendState = await (await friend.request('/api/admin/state')).json();
    assert.equal(friendState.owner, false); assert.equal(friendState.invite, null); assert.equal(friendState.channels.length, 2);
    assert.equal((await friend.request('/api/admin/invite', 'POST')).status, 403);
    assert.equal((await friend.request('/api/admin/channels/123', 'DELETE')).status, 403);

    assert.equal((await request('/api/admin/timer', 'POST', { action: 'set', seconds: -1 })).status, 400);
    assert.equal((await friend.request('/api/admin/timer', 'POST', { action: 'set', seconds: 0 })).status, 200);
    const initial = new Promise<Snapshot>(resolve => socket.once('snapshot', resolve)); socket.connect(); await initial;
    const update = new Promise<Alert>(resolve => socket.once('alert', resolve));
    assert.equal((await request('/api/admin/simulate', 'POST', { kind: 'gift', quantity: 5, user: 'Tester', channel: '456' })).status, 200);
    const alert = await update; assert.equal(alert.addedMs, 1500000); assert.equal(alert.test, true); assert.equal(alert.channel, 'User456'); assert.ok(!('eventId' in alert));
    const state = await (await request('/api/admin/state')).json(); assert.equal(state.snapshot.remainingMs, 1500000); assert.equal(state.diagnostics.overlays, 1);
    const publicData = await new Promise<Snapshot>(resolve => socket.once('snapshot', resolve));
    assert.ok(!('rules' in publicData)); assert.ok(!('account' in publicData)); assert.ok(!('tokens' in publicData));
    socket.emit('timer', { action: 'add', seconds: 9999 }); assert.equal(app.timer.snapshot().remainingMs, 1500000);

    // A new invite link invalidates the old one; removing a member signs them out.
    const renewed = await (await request('/api/admin/invite', 'POST')).json(); assert.notEqual(renewed.invite, hostState.invite);
    assert.equal((await request('/api/admin/channels/456', 'DELETE')).status, 200);
    assert.equal((await friend.request('/api/admin/state')).status, 401);
    assert.equal((await friend.request('/api/join', 'POST', { code })).status, 403);
    assert.equal((await request('/api/admin/channels/123', 'DELETE')).status, 400);

    assert.equal((await request('/api/admin/disconnect', 'POST')).status, 200);
    assert.equal((await request('/api/admin/state')).status, 401);
    assert.equal(app.twitch.owner, '123'); assert.equal(app.twitch.channels.length, 1);
    assert.ok(mock.state.calls.some(x => x.endsWith('/revoke')));
  } finally { socket.close(); await app.close(); }
});
