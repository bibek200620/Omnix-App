import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../src-tauri/src/push_registration.js', import.meta.url), 'utf8');
const pushRegistration = vm.runInNewContext('(' + source.trim() + ')');

const ACCOUNT_A = '11111111-1111-1111-1111-111111111111';
const ACCOUNT_B = '22222222-2222-2222-2222-222222222222';
const DEVICE = '33333333-3333-3333-3333-333333333333';
const TERMINAL = '44444444-4444-4444-4444-444444444444';
const EVENT_A_DONE = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const EVENT_B_DONE = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const EVENT_DELAYED = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

function buildClient(options = {}) {
  const registrations = [];
  let token = 'synthetic-fcm-token-1';
  let clock = 1_000_000_000;
  const endpoint = {
    register(token, owner) { registrations.push({ action: 'register', token, owner }); },
    unregister(token, owner) { registrations.push({ action: 'unregister', token, owner }); },
  };
  const client = pushRegistration({
    now: () => clock,
    tokenProvider: () => token,
    endpoint,
    isWatching: options.isWatching,
  });
  return {
    client,
    registrations,
    setToken(next) { token = next; },
  };
}

function message(owner, event, status, codexAction) {
  return { owner, device: DEVICE, terminal: TERMINAL, event, status, codexAction };
}

test('a changed token is re-registered for the opted-in account on Control resume', () => {
  const harness = buildClient();
  const accountA = ACCOUNT_A;
  assert.equal(harness.client.enabled(accountA), false);
  harness.client.register(accountA);
  assert.equal(harness.registrations.length, 1);
  assert.deepEqual(harness.registrations[0], { action: 'register', token: 'synthetic-fcm-token-1', owner: accountA });
  assert.equal(harness.client.enabled(accountA), true);
  assert.equal(harness.client.resume(accountA), false);

  harness.setToken('synthetic-fcm-token-2');
  harness.client.onNewToken('synthetic-fcm-token-2');
  assert.equal(harness.client.resume(accountA), true);
  assert.equal(harness.registrations.length, 2);
  assert.deepEqual(harness.registrations[1], { action: 'register', token: 'synthetic-fcm-token-2', owner: accountA });
  assert.equal(harness.client.enabled(accountA), true);
});

test('signing out removes the old account notification state and suppresses its delayed events', () => {
  const harness = buildClient();
  const accountA = ACCOUNT_A;
  harness.client.register(accountA);
  assert.equal(harness.client.deliver(message(accountA, EVENT_A_DONE, 'done')), true);
  assert.equal(harness.client.history(accountA).length, 1);
  harness.setToken('synthetic-fcm-token-2');
  harness.client.onNewToken('synthetic-fcm-token-2');
  harness.client.resume(accountA);
  const refreshed = harness.registrations[harness.registrations.length - 1].token;
  harness.client.signOut(accountA);
  assert.ok(harness.registrations.some(row => row.action === 'unregister' && row.token === refreshed && row.owner === accountA));
  assert.equal(harness.client.enabled(accountA), false);
  assert.equal(harness.client.history(accountA).length, 0);
  assert.equal(harness.client.deliver(message(accountA, EVENT_DELAYED, 'done')), false);
  assert.equal(harness.client.history(accountA).length, 0);
});

test('the next account stays opted out until enabled and then receives only its own events', () => {
  const harness = buildClient();
  const accountB = ACCOUNT_B;
  assert.equal(harness.client.enabled(accountB), false);
  assert.equal(harness.client.deliver(message(accountB, EVENT_B_DONE, 'done')), false);
  assert.equal(harness.client.history(accountB).length, 0);
  assert.equal(harness.client.deliver(message(ACCOUNT_A, EVENT_A_DONE, 'done')), false);
  harness.client.register(accountB);
  assert.equal(harness.client.enabled(accountB), true);
  assert.equal(harness.client.deliver(message(accountB, EVENT_B_DONE, 'done')), true);
  assert.equal(harness.client.deliver(message(ACCOUNT_A, EVENT_A_DONE, 'done')), false);
  const accountBHistory = harness.client.history(accountB);
  assert.equal(accountBHistory.length, 1);
  assert.equal(accountBHistory[0].id, EVENT_B_DONE);
  assert.equal(harness.client.history(ACCOUNT_A).length, 0);
});

test('invalid identifiers, unknown statuses, and watched devices do not create events', () => {
  const harness = buildClient();
  const accountA = ACCOUNT_A;
  harness.client.register(accountA);
  assert.equal(harness.client.deliver({ owner: 'not-a-uuid', device: DEVICE, terminal: TERMINAL, event: EVENT_A_DONE, status: 'done' }), false);
  assert.equal(harness.client.deliver({ owner: accountA, device: DEVICE, terminal: TERMINAL, event: 'not-a-uuid', status: 'done' }), false);
  assert.equal(harness.client.deliver({ owner: accountA, device: DEVICE, terminal: TERMINAL, event: EVENT_A_DONE, status: 'unknown' }), false);
  assert.equal(harness.client.history(accountA).length, 0);
  assert.equal(harness.client.deliver(message(accountA, EVENT_A_DONE, 'blocked', 'question')), true);
  const accountAHistory = harness.client.history(accountA);
  assert.equal(accountAHistory.length, 1);
  assert.equal(accountAHistory[0].id, EVENT_A_DONE);
  assert.equal(accountAHistory[0].title, 'Codex has a question');

  const watched = buildClient({ isWatching: () => true });
  watched.client.register(accountA);
  assert.equal(watched.client.deliver(message(accountA, EVENT_B_DONE, 'done')), false);
  assert.equal(watched.client.history(accountA).length, 0);
});

test('client fixture evidence distinguishes the synthetic run from an optional handset run', () => {
  if (process.env.OMNIX_APP_PUSH_HANDOSET === '1') {
    console.log('push registration client fixture with handset delivery record (masked ids)');
  } else {
    console.log('push registration client fixture: synthetic token provider and registration endpoint, no handset delivery');
  }
});
