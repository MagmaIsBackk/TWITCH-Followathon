import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../server/store.js';
import { TwitchService, Vault } from '../server/twitch.js';
import { testEnv, twitchMock } from './helpers.js';

test('public device login and rotating refresh tokens work without a client secret', async () => {
  const store = new Store(':memory:'); const mock = twitchMock();
  let refreshToken = 'first-refresh'; let requests = 0;
  const request: typeof fetch = async (input, init) => {
    if (String(input).endsWith('/token')) {
      const body = init?.body as URLSearchParams;
      assert.equal(body.has('client_secret'), false);
      assert.equal(body.get('client_id'), 'client');
      if (body.get('grant_type') === 'refresh_token') {
        assert.equal(body.get('refresh_token'), refreshToken);
        refreshToken = `rotated-${++requests}`;
      }
      return Response.json({ access_token: 'access', refresh_token: refreshToken, expires_in: 14400 });
    }
    return mock.request(input, init);
  };
  const twitch = new TwitchService(store, { ...testEnv(), TWITCH_CLIENT_SECRET: '' }, request);
  try {
    assert.equal(twitch.configured, true);
    assert.equal((await twitch.startDevice()).user_code, 'ABCDEFGH');
    await twitch.pollDevice('device', 'claim');
    await Promise.all([twitch.refresh('123'), twitch.refresh('123')]);
    assert.equal(requests, 1);
    await twitch.refresh('123'); assert.equal(requests, 2);
    await twitch.validate('123');
  } finally { store.close(); }
});
test('encrypted tokens, owner binding, single-flight refresh and revocation', async () => {
  const store = new Store(':memory:'); const mock = twitchMock(); const twitch = new TwitchService(store, testEnv(), mock.request);
  try {
    await assert.rejects(twitch.pollDevice('device', 'login'));
    await twitch.pollDevice('device', 'claim'); assert.equal(twitch.owner, '123');
    assert.ok(!store.get<string>('tokens:123')!.includes('private-access'));
    await Promise.all([twitch.refresh('123'), twitch.refresh('123'), twitch.refresh('123')]); assert.equal(mock.state.refreshes, 1);
    mock.state.expired = true; await twitch.validate('123'); assert.equal(mock.state.refreshes, 2);
    mock.state.user = '123'; mock.state.revoked = true; mock.state.tokenStatus = 400;
    await assert.rejects(twitch.validate('123')); assert.equal(twitch.connected('123'), false); assert.equal(twitch.owner, '123');
  } finally { store.close(); }
});
test('group membership: invite required, pending codes, owner protected', async () => {
  const store = new Store(':memory:'); const mock = twitchMock(); const twitch = new TwitchService(store, testEnv(), mock.request);
  try {
    await twitch.pollDevice('device', 'claim');
    mock.state.pending = true; assert.equal(await twitch.pollDevice('device', 'join'), null); mock.state.pending = false;
    mock.state.user = '456';
    await assert.rejects(twitch.pollDevice('device', 'login')); await assert.rejects(twitch.pollDevice('device', 'claim'));
    assert.equal(twitch.channels.length, 1);
    await twitch.pollDevice('device', 'join');
    assert.deepEqual(twitch.channels.map(c => c.id), ['123', '456']); assert.equal(twitch.owner, '123');
    assert.equal(twitch.connected('456'), true); await twitch.pollDevice('device', 'login');
    await assert.rejects(twitch.remove('123'));
    await twitch.remove('456'); assert.deepEqual(twitch.channels.map(c => c.id), ['123']); assert.equal(twitch.connected('456'), false);
    assert.equal(twitch.connected('123'), true);
  } finally { store.close(); }
});
test('single-channel installs migrate to the group layout', () => {
  const store = new Store(':memory:');
  try {
    const account = { id: '123', login: 'a', display_name: 'A', profile_image_url: 'https://static-cdn.jtvnw.net/a.png' };
    store.set('owner', '123'); store.set('account', account); store.set('tokens', 'encrypted');
    const twitch = new TwitchService(store, testEnv(), twitchMock().request);
    assert.deepEqual(twitch.channels, [account]); assert.equal(twitch.connected('123'), true); assert.equal(store.get('tokens'), undefined);
  } finally { store.close(); }
});
test('vault detects tampering and never accepts a different encryption key', () => {
  const vault = new Vault('one'); const encrypted = vault.encrypt({ token: 'private' });
  assert.deepEqual(vault.decrypt(encrypted), { token: 'private' });
  assert.throws(() => new Vault('two').decrypt(encrypted));
  const raw = Buffer.from(encrypted, 'base64'); raw[30] ^= 1;
  assert.throws(() => vault.decrypt(raw.toString('base64')));
});
