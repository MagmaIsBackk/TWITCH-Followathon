import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type WebSocket from 'ws';
import { Store } from '../server/store.js';
import { TimerService } from '../server/timer.js';
import { TwitchService } from '../server/twitch.js';
import { EventSub } from '../server/eventsub.js';
import { testEnv, twitchMock } from './helpers.js';
class FakeSocket extends EventEmitter {
  closed = false;
  close() { if (!this.closed) { this.closed = true; this.emit('close'); } }
  terminate() { this.close(); }
  frame(type: string, payload: unknown, id: string = crypto.randomUUID()) {
    this.emit('message', Buffer.from(JSON.stringify({ metadata: { message_id: id, message_type: type, message_timestamp: new Date().toISOString() }, payload })));
  }
}
const settle = () => new Promise(resolve => setTimeout(resolve, 30));
test('EventSub subscriptions, early delivery, replay, migration and revocation', { timeout: 10000 }, async () => {
  const store = new Store(':memory:'); const mock = twitchMock(); const twitch = new TwitchService(store, testEnv(), mock.request);
  const timer = new TimerService(store); const sockets: FakeSocket[] = []; const urls: string[] = [];
  const eventsub = new EventSub(twitch, timer, '123', url => { urls.push(url); const ws = new FakeSocket(); sockets.push(ws); return ws as unknown as WebSocket; });
  twitch.on('disconnected', () => eventsub.stop());
  timer.on('event', e => { if (e.eventId === 'follow-1') assert.equal(e.channel, 'User123'); });
  try {
    await twitch.pollDevice('device', 'claim'); timer.command('set', 0); eventsub.start();
    const ws = sockets[0];
    ws.frame('session_welcome', { session: { id: 'session1', keepalive_timeout_seconds: 10 } });
    const follow = { subscription: { id: 'sub-channel.follow', type: 'channel.follow', version: '2', condition: { broadcaster_user_id: '123' } }, event: { broadcaster_user_id: '123', user_name: 'Alice' } };
    ws.frame('notification', follow, 'follow-1'); await settle();
    assert.equal(eventsub.diagnostics.subscriptions, 5); assert.equal(eventsub.status, 'Connecté');
    assert.equal(timer.snapshot().remainingMs, 60000);
    ws.frame('notification', follow, 'follow-1'); await settle(); assert.equal(timer.snapshot().remainingMs, 60000);
    ws.frame('notification', { ...follow, subscription: { ...follow.subscription, id: 'unrecognized' } }, 'bad'); await settle();
    assert.equal(timer.snapshot().remainingMs, 60000);
    ws.frame('session_reconnect', { session: { id: 'session1', reconnect_url: 'wss://eventsub.wss.twitch.tv/ws?reconnect=opaque' } }); await settle();
    assert.equal(sockets.length, 2); assert.equal(ws.closed, false);
    sockets[1].frame('session_welcome', { session: { id: 'session2', keepalive_timeout_seconds: 10 } }); await settle();
    assert.equal(ws.closed, true); assert.equal(mock.state.calls.filter(x => x.endsWith('/eventsub/subscriptions')).length, 5);
    sockets[1].frame('notification', follow, 'follow-2'); await settle(); assert.equal(timer.snapshot().remainingMs, 120000);
    sockets[1].frame('revocation', { subscription: { id: 'sub-channel.follow', type: 'channel.follow', status: 'authorization_revoked' } }); await settle();
    assert.equal(twitch.connected('123'), false); assert.equal(eventsub.status, 'Déconnecté'); assert.equal(sockets[1].closed, true);
    assert.equal(urls[1], 'wss://eventsub.wss.twitch.tv/ws?reconnect=opaque');
  } finally { eventsub.stop(); store.close(); }
});
test('unexpected disconnect creates a new socket and resubscribes', { timeout: 10000 }, async () => {
  const store = new Store(':memory:'); const mock = twitchMock(); const twitch = new TwitchService(store, testEnv(), mock.request);
  const sockets: FakeSocket[] = []; const eventsub = new EventSub(twitch, new TimerService(store), '123', () => { const s = new FakeSocket(); sockets.push(s); return s as unknown as WebSocket; });
  try {
    await twitch.pollDevice('device', 'claim'); eventsub.start();
    sockets[0].frame('session_welcome', { session: { id: 'one', keepalive_timeout_seconds: 10 } }); await settle();
    sockets[0].close(); await new Promise(resolve => setTimeout(resolve, 1800));
    assert.equal(sockets.length, 2);
    sockets[1].frame('session_welcome', { session: { id: 'two', keepalive_timeout_seconds: 10 } }); await settle();
    assert.equal(eventsub.status, 'Connecté'); assert.equal(mock.state.calls.filter(x => x.endsWith('/eventsub/subscriptions')).length, 10);
  } finally { eventsub.stop(); store.close(); }
});
