import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/store.js';
import { TimerService } from '../server/timer.js';
import { normalizeEvent } from '../server/eventsub.js';
import { formatTime } from '../shared/model.js';

test('timer server clock, pause, resume, stop, reset, finish and edits', () => {
  const store = new Store(':memory:'); let now = 1000; const timer = new TimerService(store, () => now);
  try {
    timer.command('set', 120); timer.command('start'); now += 30000;
    assert.equal(timer.snapshot().remainingMs, 90000);
    timer.command('pause'); now += 90000; assert.equal(timer.snapshot().remainingMs, 90000);
    timer.command('resume'); now += 10000; assert.equal(timer.snapshot().remainingMs, 80000);
    timer.command('add', 60); assert.equal(timer.snapshot().remainingMs, 140000);
    timer.command('remove', 1000); assert.equal(timer.snapshot().status, 'finished');
    timer.command('set', 10); assert.equal(timer.snapshot().status, 'finished');
    timer.command('start'); now += 10001; assert.equal(timer.snapshot().remainingMs, 0);
    assert.equal(timer.snapshot().status, 'finished'); timer.command('reset');
    assert.equal(timer.snapshot().remainingMs, 172800000); assert.equal(timer.snapshot().status, 'stopped');
    timer.command('start'); timer.command('stop'); now += 5000;
    assert.equal(timer.snapshot().remainingMs, 172800000);
    assert.equal(formatTime((52 * 3600 + 34 * 60 + 12) * 1000), '52:34:12');
  } finally { store.close(); }
});
test('max cap records actual credit and accepts unlimited configured time', () => {
  const store = new Store(':memory:'); const timer = new TimerService(store, () => 1000);
  try {
    timer.command('set', 72 * 3600 - 600);
    const event = timer.credit('gift', 6, 'Alice', 'gift-1')!;
    assert.equal(timer.snapshot().remainingMs, 72 * 3600000); assert.equal(event.addedMs, 600000); assert.equal(event.requestedMs, 1800000);
    timer.configure({ ...timer.config, maxEnabled: false }); timer.credit('gift', 20, 'Alice', 'gift-2');
    assert.equal(timer.snapshot().remainingMs, 72 * 3600000 + 6000000);
    timer.configure({ ...timer.config, maxEnabled: true, maxSeconds: 3600 });
    assert.equal(timer.snapshot().remainingMs, 3600000);
  } finally { store.close(); }
});
test('all rule types and fractional Bits apply exact configured amounts', () => {
  const store = new Store(':memory:'); const timer = new TimerService(store);
  try {
    timer.command('set', 0);
    for (const [kind, qty, expected] of [['follow', 1, 60000], ['tier1', 1, 300000], ['tier2', 1, 600000], ['tier3', 1, 1200000], ['resub', 1, 300000], ['gift', 20, 6000000], ['bits', 50, 30000], ['bits', 1000, 600000]] as const) {
      assert.equal(timer.credit(kind, qty, 'Viewer123', `${kind}-${qty}`)!.addedMs, expected);
    }
    assert.throws(() => timer.credit('gift', -1, 'x', 'bad'));
    assert.throws(() => timer.configure({ ...timer.config, rules: { ...timer.config.rules, bitsUnit: 0 } }));
  } finally { store.close(); }
});
test('durable deduplication and wall clock survive a full repository reopen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'followathon-')); const path = join(dir, 'test.sqlite');
  let store = new Store(path); let now = 1000;
  try {
    let timer = new TimerService(store, () => now); timer.command('set', 120); timer.command('start');
    timer.credit('follow', 1, 'Alice', 'same-id'); assert.equal(timer.credit('follow', 1, 'Alice', 'same-id'), null);
    store.close(); now += 30000; store = new Store(path); timer = new TimerService(store, () => now);
    assert.equal(timer.snapshot().remainingMs, 150000); assert.equal(timer.credit('follow', 1, 'Alice', 'same-id'), null);
    assert.equal(store.history().filter(e => e.eventId === 'same-id').length, 1);
    const before = timer.snapshot().remainingMs;
    const original = store.addEvent.bind(store); store.addEvent = () => { throw new Error('Disk failure'); };
    assert.throws(() => timer.credit('gift', 5, 'Alice', 'rollback'));
    store.addEvent = original;
    assert.equal(timer.snapshot().remainingMs, before); assert.equal(store.hasEvent('rollback'), false);
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});
test('gift overlaps, first-month messages, anonymous cheer and wrong channels', () => {
  const event = { broadcaster_user_id: '123', user_name: 'Alice' };
  assert.equal(normalizeEvent('channel.subscribe', { ...event, tier: '1000', is_gift: true }, '123'), null);
  assert.deepEqual(normalizeEvent('channel.subscription.gift', { ...event, total: 20 }, '123'), { kind: 'gift', quantity: 20, user: 'Alice' });
  assert.equal(normalizeEvent('channel.subscription.message', { ...event, cumulative_months: 1 }, '123'), null);
  assert.equal(normalizeEvent('channel.subscription.message', { ...event, cumulative_months: 3 }, '123')?.kind, 'resub');
  assert.equal(normalizeEvent('channel.follow', event, 'wrong'), null);
  assert.equal(normalizeEvent('channel.cheer', { ...event, is_anonymous: true, bits: 500 }, '123')?.user, 'Anonyme');
});
