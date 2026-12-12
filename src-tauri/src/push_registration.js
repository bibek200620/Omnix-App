function pushRegistration(deps) {
  const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const DAY = 24 * 60 * 60 * 1000;
  const backing = new Map();
  const store = deps.storage || {
    get: key => backing.has(key) ? backing.get(key) : null,
    set: (key, value) => { backing.set(key, String(value)); },
    remove: key => { backing.delete(key); },
  };

  function read(key) {
    const value = store.get(key);
    return value == null ? null : value;
  }

  function write(key, value) {
    store.set(key, value);
  }

  function remove(key) {
    store.remove(key);
  }

  function stored(key, fallback) {
    const value = read(key);
    return value == null ? fallback : value;
  }

  function validID(value) {
    return typeof value === 'string' && UUID_PATTERN.test(value);
  }

  function equalsIgnoreCase(left, right) {
    return String(left).toLowerCase() === String(right).toLowerCase();
  }

  function enabled(owner) {
    if (typeof owner !== 'string' || owner.length === 0) return false;
    return equalsIgnoreCase(owner, stored('owner', ''));
  }

  function now() {
    return deps.now();
  }

  function titleFor(status, codexAction) {
    if (status == null) return null;
    if (status === "blocked") {
      if (codexAction === "question") return "Codex has a question";
      if (codexAction === "permission") return "Codex needs permission";
      if (codexAction === "auth") return "Codex needs sign-in";
      return "A Mac terminal needs input";
    }
    if (status === "done") return "A Mac terminal finished";
    if (status === "error") return "A Mac terminal reported an error";
    return null;
  }

  function detailFor(status, codexAction) {
    if (status === "blocked") {
      if (codexAction === "question") return "The coding agent is waiting for an answer.";
      if (codexAction === "permission") return "The coding agent is waiting for permission.";
      if (codexAction === "auth") return "The coding agent needs you to sign in.";
      return "The terminal needs input.";
    }
    if (status === "done") return "The task finished. Open the terminal to review the output.";
    return "A Mac terminal reported an error.";
  }

  const events = new Map();

  function remember(owner, item) {
    let list = events.get(owner);
    if (list == null) {
      list = new Map();
      events.set(owner, list);
    }
    list.set(item.id, item);
  }

  function history(owner) {
    const list = events.get(owner);
    return list == null ? [] : Array.from(list.values());
  }

  function forgetOwner(owner) {
    events.delete(owner);
  }

  function accountOf(session) {
    if (session == null) return null;
    return typeof session === 'string' ? session : session.userID();
  }

  function register(session) {
    const owner = accountOf(session);
    if (owner == null) throw new Error("A push session is required.");
    const token = deps.tokenProvider();
    deps.endpoint.register(token, owner);
    write('owner', owner);
    write('token', token);
    write('updated', String(now()));
  }

  function disable() {
    const token = stored('token', '');
    remove('owner');
    remove('token');
    remove('updated');
    return token;
  }

  function resume(session) {
    const owner = accountOf(session);
    if (owner == null || !enabled(owner)) return false;
    if (now() - Number(stored('updated', '0')) <= DAY) return false;
    register(session);
    return true;
  }

  function onNewToken(token) {
    if (token !== stored('token', '')) remove('updated');
  }

  function signOut(session) {
    const owner = accountOf(session);
    if (owner == null) throw new Error("A push session is required.");
    const token = disable();
    if (token != null && token.length > 0) deps.endpoint.unregister(token, owner);
    forgetOwner(owner);
    return token;
  }

  function deliver(message) {
    const data = message || {};
    const owner = data.owner;
    const device = data.device;
    const terminal = data.terminal;
    const event = data.event;
    const status = data.status;
    if (!validID(owner) || !validID(device) || !validID(terminal) || !validID(event) || status == null) return false;
    if (!enabled(owner)) return false;
    if (typeof deps.isWatching === 'function' && deps.isWatching(String(device).toLowerCase())) return false;
    const title = titleFor(status, data.codexAction);
    if (title == null) return false;
    remember(owner, { id: event, device, terminal, title, detail: detailFor(status, data.codexAction), time: now() });
    return true;
  }

  return {
    enabled,
    register,
    disable,
    resume,
    onNewToken,
    signOut,
    deliver,
    history,
  };
}
