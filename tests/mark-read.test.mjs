import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const dataSource = readFileSync(new URL('../src-tauri/src/desktop_data.js', import.meta.url), 'utf8');
const desktopData = vm.runInNewContext('(' + dataSource.trim() + ')');

const desktopViewsSource = readFileSync(new URL('../src-tauri/src/desktop_views.js', import.meta.url), 'utf8');
const desktopViews = vm.runInNewContext('(' + desktopViewsSource.trim() + ')');

const mobileViewsSource = readFileSync(new URL('../src-tauri/src/mobile_views.js', import.meta.url), 'utf8');
const mobileViews = vm.runInNewContext('(' + mobileViewsSource.trim() + ')', { desktopViews });

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test('createMarkRead deduplicates slow in-flight requests and shares the result', async () => {
  const data = desktopData({}, {});
  let calls = 0;
  const request = deferred();
  const markRead = data.createMarkRead(() => {
    calls += 1;
    return request.promise;
  });

  assert.equal(markRead.pending, false);

  const first = markRead.run();
  const second = markRead.run();
  const third = markRead.run();

  assert.equal(calls, 1);
  assert.equal(markRead.pending, true);
  assert.strictEqual(second, first);
  assert.strictEqual(third, first);

  const payload = { ok: true, count: 3 };
  request.resolve(payload);

  const results = await Promise.all([first, second, third]);
  assert.deepEqual(results, [payload, payload, payload]);
  assert.equal(markRead.pending, false);
});

test('createMarkRead clears pending on failure, preserves unread state, and allows retry', async () => {
  const data = desktopData({}, {});
  let calls = 0;
  const requests = [deferred(), deferred()];
  const markRead = data.createMarkRead(() => {
    const next = requests[calls];
    calls += 1;
    return next.promise;
  });

  let mentions = [
    { id: 'm1', read_at: null },
    { id: 'm2', read_at: null },
  ];
  let markReadPending = false;
  let refreshCount = 0;
  const errors = [];

  const unreadItems = () => mentions.filter(item => !item.read_at);
  const isDisabled = () => unreadItems().length === 0 || markReadPending;

  async function tapMarkAllRead() {
    if (isDisabled() || markRead.pending) return;
    markReadPending = true;
    try {
      await markRead.run();
      mentions = mentions.map(item => ({ ...item, read_at: '2026-01-01T00:00:00Z' }));
      refreshCount += 1;
    } catch (error) {
      errors.push(error);
    } finally {
      markReadPending = false;
    }
  }

  // Initially enabled with 2 unread items.
  assert.equal(isDisabled(), false);

  // First tap enters pending state and disables the button.
  const firstAttempt = tapMarkAllRead();
  assert.equal(calls, 1);
  assert.equal(markRead.pending, true);
  assert.equal(isDisabled(), true);

  // Repeated taps while pending are ignored.
  await tapMarkAllRead();
  assert.equal(calls, 1);

  // First request fails: error surfaces, pending clears, unread list is untouched, button re-enables.
  const failure = new Error('Network error');
  requests[0].reject(failure);
  await firstAttempt;

  assert.equal(errors.length, 1);
  assert.strictEqual(errors[0], failure);
  assert.equal(markRead.pending, false);
  assert.equal(refreshCount, 0);
  assert.equal(unreadItems().length, 2);
  assert.equal(isDisabled(), false);

  // Retry sends a new request and disables the button while in-flight.
  const retryAttempt = tapMarkAllRead();
  assert.equal(calls, 2);
  assert.equal(markRead.pending, true);
  assert.equal(isDisabled(), true);

  // Retry succeeds: unread list is updated and button stays disabled with 0 unread items.
  requests[1].resolve({ ok: true });
  await retryAttempt;

  assert.equal(markRead.pending, false);
  assert.equal(refreshCount, 1);
  assert.equal(unreadItems().length, 0);
  assert.equal(isDisabled(), true);
});

test('desktop and mobile inbox views reflect pending and retry states on Mark all read', () => {
  const desktop = desktopViews({});
  const mobile = mobileViews({});
  const baseView = { tab: 'All activity', inbox: [], unread: 2, markReadPending: false };

  // Desktop: enabled with unread items.
  const desktopReady = desktop.inbox(baseView);
  assert.match(desktopReady, /<button[^>]*data-action="mark-read"[^>]*>Mark all read<\/button>/);
  assert.doesNotMatch(desktopReady, /<button[^>]*data-action="mark-read"[^>]*disabled/);

  // Desktop: disabled with pending label while pending.
  const desktopPending = desktop.inbox({ ...baseView, markReadPending: true });
  assert.match(desktopPending, /<button[^>]*data-action="mark-read"[^>]*disabled[^>]*>Marking…<\/button>/);

  // Desktop: disabled with default label when no unread items remain.
  const desktopEmpty = desktop.inbox({ ...baseView, unread: 0 });
  assert.match(desktopEmpty, /<button[^>]*data-action="mark-read"[^>]*disabled[^>]*>Mark all read<\/button>/);

  // Mobile: icon-only button enabled with Mark all read aria-label/title.
  const mobileReady = mobile.inbox(baseView);
  assert.match(mobileReady, /<button[^>]*data-action="mark-read"[^>]*aria-label="Mark all read" title="Mark all read"[^>]*>/);
  assert.doesNotMatch(mobileReady, /<button[^>]*data-action="mark-read"[^>]*disabled/);

  // Mobile: disabled with Marking… aria-label and title while pending.
  const mobilePending = mobile.inbox({ ...baseView, markReadPending: true });
  assert.match(mobilePending, /<button[^>]*data-action="mark-read"[^>]*aria-label="Marking…" title="Marking…"[^>]*disabled[^>]*>/);

  // Mobile: disabled when no unread items remain.
  const mobileEmpty = mobile.inbox({ ...baseView, unread: 0 });
  assert.match(mobileEmpty, /<button[^>]*data-action="mark-read"[^>]*aria-label="Mark all read" title="Mark all read"[^>]*disabled[^>]*>/);
});
