import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const dataSource = readFileSync(new URL('../src-tauri/src/desktop_data.js', import.meta.url), 'utf8');
const desktopViewsSource = readFileSync(new URL('../src-tauri/src/desktop_views.js', import.meta.url), 'utf8');
const desktopUiSource = readFileSync(new URL('../src-tauri/src/desktop_ui.js', import.meta.url), 'utf8');
const mobileViewsSource = readFileSync(new URL('../src-tauri/src/mobile_views.js', import.meta.url), 'utf8');

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeStorage() {
  const values = new Map();
  return {
    getItem: key => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => { values.set(key, String(value)); },
    removeItem: key => { values.delete(key); },
    clear: () => { values.clear(); },
  };
}

function makeElement(tag = 'div') {
  const listeners = new Map();
  const element = {
    tagName: String(tag).toUpperCase(),
    id: '',
    dataset: {},
    style: { setProperty() {} },
    classList: { add() {}, remove() {}, contains() { return false; } },
    children: [],
    textContent: '',
    innerHTML: '',
    hidden: false,
    disabled: false,
    open: false,
    value: '',
    append(...nodes) { element.children.push(...nodes); },
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener() {},
    setAttribute() {},
    getAttribute() { return null; },
    removeAttribute() {},
    toggleAttribute() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getElementById() { return null; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 100 }; },
    focus() {},
    scrollIntoView() {},
    close() { element.open = false; },
    attachShadow() {
      element.shadowRoot = makeElement('shadow-root');
      element.shadowRoot.activeElement = null;
      return element.shadowRoot;
    },
    listeners,
  };
  return element;
}

// Boot the real desktop UI in a vm context with a fake DOM and a fake
// transport, on the inbox route, and hand back the controls a test needs to
// drive the real mark-read click handler.
async function bootInboxApp() {
  const mentions = [
    { id: 'm1', source_title: 'First mention', source_preview: 'Preview one', mentioned_by_name: 'Alice', created_at: '2026-12-10T00:00:00Z', read_at: null, source_url: 'https://www.omni-x.co.in/chat?conversation=c1' },
    { id: 'm2', source_title: 'Second mention', source_preview: 'Preview two', mentioned_by_name: 'Bob', created_at: '2026-12-10T01:00:00Z', read_at: null, source_url: 'https://www.omni-x.co.in/chat?conversation=c2' },
  ];
  let patchCalls = 0;
  const patchQueue = [];
  const context = { user: 'u1', workspace: 'w1', profile: { display_name: 'Test User', username: 'test' } };
  const transport = {
    context: () => context,
    sessionUser: () => context.user,
    get: async url => {
      if (url === '/profile') return { ...context.profile };
      if (url === '/workspaces/hierarchy') return [{ id: 'w1', name: 'Workspace One' }];
      if (url === '/workspaces/w1/mentions') return mentions;
      if (url === '/workspaces/w1/activity') return [];
      if (url === '/workspace-invites') return [];
      if (url === '/conversations') return [];
      if (url === '/workspaces/w1/mentions/unread-count') {
        return { unread_count: mentions.filter(item => !item.read_at).length };
      }
      throw new Error('unexpected GET ' + url);
    },
    request: async (url, options) => {
      if (url === '/workspaces/w1/mentions/read-all' && options?.method === 'PATCH') {
        patchCalls += 1;
        const next = deferred();
        patchQueue.push(next);
        return next.promise;
      }
      throw new Error('unexpected request ' + url);
    },
  };

  const created = [];
  const doc = {
    createElement: tag => {
      const element = makeElement(tag);
      created.push(element);
      return element;
    },
    body: { append() {} },
    documentElement: { hasAttribute: () => false },
    addEventListener() {},
    readyState: 'complete',
    fonts: undefined,
    hidden: false,
  };
  const sandbox = {
    console,
    // The vm context has no URL / structuredClone / AbortController of its
    // own, so the outer realm's are supplied (the app needs all three).
    URL,
    structuredClone,
    AbortController,
    location: { origin: 'https://www.omni-x.co.in', href: 'https://www.omni-x.co.in/notifications', pathname: '/notifications', search: '', replace() {}, assign() {}, reload() {} },
    history: { pushState() {}, replaceState() {}, state: null, back() {} },
    navigator: { platform: 'Linux x86_64', onLine: true, clipboard: { writeText: async () => {} } },
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    document: doc,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    addEventListener() {},
  };
  sandbox.window = sandbox;
  sandbox.top = sandbox;
  vm.createContext(sandbox);

  const desktopData = vm.runInContext('(' + dataSource.trim() + ')', sandbox);
  const desktopViews = vm.runInContext('(' + desktopViewsSource.trim() + ')', sandbox);
  const install = vm.runInContext('(' + desktopUiSource.trim() + ')', sandbox);
  install('', {}, desktopViews, () => ({ panel: () => '' }), desktopData, () => transport, () => {}, '', 'web', '', undefined, '0.1.4');

  const host = created.find(element => element.id === 'omnix-desktop');
  assert.ok(host, 'desktop host element was mounted');
  const root = host.shadowRoot;
  const canvas = root.children[1];
  const feedback = root.children[3];
  const click = root.listeners.get('click');
  assert.equal(typeof click, 'function', 'click listener was registered on the shadow root');

  const flush = async (times = 5) => {
    for (let i = 0; i < times; i++) await new Promise(resolve => setImmediate(resolve));
  };
  for (let i = 0; i < 40; i++) {
    await flush(2);
    if (canvas.innerHTML.includes('Mark all read')) break;
  }
  assert.ok(canvas.innerHTML.includes('Mark all read'), 'inbox did not render the Mark all read button');

  const markReadButton = () => {
    const match = canvas.innerHTML.match(/<button[^>]*data-action="mark-read"[^>]*>([^<]*)<\/button>/);
    assert.ok(match, 'mark-read button not found in rendered markup');
    return { disabled: /disabled/.test(match[0]), label: match[1] };
  };
  const sidebarUnread = () => {
    const match = canvas.innerHTML.match(/Inbox · (\d+)/);
    return match ? Number(match[1]) : 0;
  };
  const unreadRows = () => (canvas.innerHTML.match(/record-row unread/g) || []).length;

  return {
    canvas,
    feedback,
    get patchCalls() { return patchCalls; },
    flush,
    markReadButton,
    sidebarUnread,
    unreadRows,
    tapMarkRead({ disabled = false } = {}) {
      const button = { dataset: { action: 'mark-read' }, disabled };
      return click({ target: { closest: selector => (selector === 'button[data-action]' ? button : null) } });
    },
    resolvePatch() {
      mentions.forEach(item => { item.read_at = '2026-12-10T02:00:00Z'; });
      patchQueue.shift().resolve({ ok: true });
    },
    // Resolve every in-flight PATCH (in the correct code there is only ever
    // one; draining the queue also keeps a duplicate-request regression from
    // hanging the test on an unawaited second request).
    resolveAllPatches() {
      while (patchQueue.length) {
        mentions.forEach(item => { item.read_at = '2026-12-10T02:00:00Z'; });
        patchQueue.shift().resolve({ ok: true });
      }
    },
    rejectPatch(error) {
      patchQueue.shift().reject(error);
    },
  };
}

test('slow mark-all-read request through the real handler sends one request for repeated taps', async () => {
  const app = await bootInboxApp();

  assert.equal(app.patchCalls, 0);
  assert.deepEqual(app.markReadButton(), { disabled: false, label: 'Mark all read' });
  assert.equal(app.sidebarUnread(), 2);
  assert.equal(app.unreadRows(), 2);

  const first = app.tapMarkRead();
  assert.equal(app.patchCalls, 1);
  assert.deepEqual(app.markReadButton(), { disabled: true, label: 'Marking…' });

  // Repeated taps while the request is pending send nothing. They are not
  // awaited here: a tap that reaches the handler waits on the same
  // in-flight request, so it can only settle once the request settles.
  const disabledTap = app.tapMarkRead({ disabled: true });
  const racingTap = app.tapMarkRead({ disabled: false });

  app.resolveAllPatches();
  await first;
  await disabledTap;
  await racingTap;
  await app.flush(4);

  assert.equal(app.patchCalls, 1);
  assert.equal(app.sidebarUnread(), 0);
  assert.equal(app.unreadRows(), 0);
  assert.deepEqual(app.markReadButton(), { disabled: true, label: 'Mark all read' });
});

test('failed mark-all-read through the real handler keeps unread items and a retry resyncs the inbox', async () => {
  const app = await bootInboxApp();

  const first = app.tapMarkRead();
  assert.equal(app.patchCalls, 1);
  assert.deepEqual(app.markReadButton(), { disabled: true, label: 'Marking…' });

  // First request fails: error surfaces as a toast, pending clears, the
  // unread list is untouched and the button re-enables for a retry.
  app.rejectPatch(new Error('Network error'));
  await first;
  await app.flush(4);

  assert.equal(app.patchCalls, 1);
  assert.equal(app.sidebarUnread(), 2);
  assert.equal(app.unreadRows(), 2);
  assert.deepEqual(app.markReadButton(), { disabled: false, label: 'Mark all read' });
  assert.equal(app.feedback.textContent, 'Check your connection and try again.');

  // Retry sends a new request and disables the button while in-flight.
  const retry = app.tapMarkRead();
  assert.equal(app.patchCalls, 2);
  assert.deepEqual(app.markReadButton(), { disabled: true, label: 'Marking…' });

  // Retry succeeds: the inbox resyncs instead of staying stale.
  app.resolvePatch();
  await retry;
  await app.flush(4);

  assert.equal(app.patchCalls, 2);
  assert.equal(app.sidebarUnread(), 0);
  assert.equal(app.unreadRows(), 0);
  assert.deepEqual(app.markReadButton(), { disabled: true, label: 'Mark all read' });
});

test('desktop and mobile inbox views reflect pending and retry states on Mark all read', () => {
  const desktopViews = vm.runInNewContext('(' + desktopViewsSource.trim() + ')');
  const mobileViews = vm.runInNewContext('(' + mobileViewsSource.trim() + ')', { desktopViews });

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
